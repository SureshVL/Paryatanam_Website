import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";
import { PHOTO_BLOGS, PHOTO_GALLERIES, PHOTO_TESTIMONIES } from "./photoStories.js";
import { fetchVpsManifest, getVpsConfig } from "./vpsMedia.js";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(__dirname, "data");
export const SEED_WEBP_DIR = path.join(DATA_DIR, "seed-webp");
export const MEDIA_SEED_FILE = path.join(DATA_DIR, "site-media.json");

const DEFAULT_EXTERNAL_MEDIA_DIR = "/var/www/paryatanam-media";
const configuredMediaDir = String(process.env.SITE_MEDIA_DIR || "").trim();
const resolvedExternalRoot = configuredMediaDir
  ? path.resolve(configuredMediaDir)
  : process.platform === "linux" && fs.existsSync(DEFAULT_EXTERNAL_MEDIA_DIR)
  ? DEFAULT_EXTERNAL_MEDIA_DIR
  : null;

export const USING_EXTERNAL_STORAGE = Boolean(resolvedExternalRoot);
export const MEDIA_RUNTIME_DIR = resolvedExternalRoot || DATA_DIR;
export const UPLOADS_DIR = resolvedExternalRoot
  ? path.join(resolvedExternalRoot, "site-photos")
  : path.join(__dirname, "uploads", "site-photos");
export const WEB_UPLOADS_DIR = path.join(UPLOADS_DIR, "web");
export const MEDIA_STATE_FILE = path.join(MEDIA_RUNTIME_DIR, "site-media.runtime.json");

const WEBP_MAX_DIMENSION = 1600;
const WEBP_QUALITY = 82;

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);

const PROTECTED_URLS = new Set([
  ...PHOTO_BLOGS.map((b) => b.image),
  ...PHOTO_GALLERIES.flatMap((g) => g.photos.map((p) => p.url)),
  ...PHOTO_TESTIMONIES.flatMap((t) => (t.photos ?? []).map((p) => p.url)),
]);

export function ensureMediaDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(MEDIA_RUNTIME_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(WEB_UPLOADS_DIR, { recursive: true });
}

export function resolveLocalMediaFilePath(photoUrl) {
  if (typeof photoUrl !== "string") return null;
  const clean = photoUrl.split("?")[0].trim();
  if (!clean.startsWith("/uploads/site-photos/")) return null;
  const rel = clean.slice("/uploads/site-photos/".length);
  if (!rel) return null;
  if (rel.startsWith("web/")) {
    const safeName = path.basename(rel.slice("web/".length));
    if (!safeName) return null;
    const resolved = path.resolve(WEB_UPLOADS_DIR, safeName);
    return resolved.startsWith(WEB_UPLOADS_DIR + path.sep) ? resolved : null;
  }
  const safeName = path.basename(rel);
  if (!safeName) return null;
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  return resolved.startsWith(UPLOADS_DIR + path.sep) ? resolved : null;
}

export function sanitizeExtension(filename, mimeType) {
  const extFromName = path.extname(filename || "").toLowerCase().replace(/[^a-z0-9.]/g, "");
  if (IMAGE_EXTENSIONS.has(extFromName)) {
    return extFromName;
  }
  if (mimeType === "image/png") return ".png";
  if (mimeType === "image/webp") return ".webp";
  if (mimeType === "image/gif") return ".gif";
  if (mimeType === "image/avif") return ".avif";
  return ".jpg";
}

export function detectImageSignature(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.slice(0, 3).toString("ascii") === "GIF") return "image/gif";
  if (buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  if (buf.slice(4, 8).toString("ascii") === "ftyp") return "image/avif";
  return null;
}

function classifyResolution(width, height) {
  const maxDim = Math.max(width, height);
  const minDim = Math.min(width, height);
  if (maxDim >= 3200 || minDim >= 2000) return "4K+";
  if (maxDim >= 1800 || minDim >= 1000) return "Full HD";
  if (maxDim >= 1200 || minDim >= 720) return "HD";
  return "Standard";
}

function classifyOrientation(width, height) {
  if (!width || !height) return "landscape";
  const ratio = width / height;
  if (ratio > 1.12) return "landscape";
  if (ratio < 0.88) return "portrait";
  return "square";
}

function readUInt16(buf, offset, littleEndian) {
  if (offset + 2 > buf.length) return 0;
  return littleEndian ? buf.readUInt16LE(offset) : buf.readUInt16BE(offset);
}

function readUInt32(buf, offset, littleEndian) {
  if (offset + 4 > buf.length) return 0;
  return littleEndian ? buf.readUInt32LE(offset) : buf.readUInt32BE(offset);
}

function parseAsciiTag(buf, tiffStart, valueOffset, count, littleEndian) {
  if (count <= 0 || count > 64) return null;
  const start = count <= 4 ? valueOffset : tiffStart + readUInt32(buf, valueOffset, littleEndian);
  if (start < 0 || start + count > buf.length) return null;
  return buf.slice(start, start + count).toString("ascii").replace(/\0+$/, "").trim() || null;
}

function parseExifData(buf, app1Start, app1End) {
  let orientation = 1;
  let dateTaken = null;
  if (app1Start + 14 > app1End) return { orientation, dateTaken };
  if (buf.slice(app1Start, app1Start + 6).toString("ascii") !== "Exif\0\0") {
    return { orientation, dateTaken };
  }

  const tiffStart = app1Start + 6;
  const byteOrder = buf.slice(tiffStart, tiffStart + 2).toString("ascii");
  if (byteOrder !== "II" && byteOrder !== "MM") return { orientation, dateTaken };
  const littleEndian = byteOrder === "II";

  const firstIfdRel = readUInt32(buf, tiffStart + 4, littleEndian);
  const ifd0Start = tiffStart + firstIfdRel;
  if (ifd0Start + 2 > app1End) return { orientation, dateTaken };

  const entryCount = readUInt16(buf, ifd0Start, littleEndian);
  let exifIfdRel = 0;

  for (let i = 0; i < entryCount; i++) {
    const entryOffset = ifd0Start + 2 + i * 12;
    if (entryOffset + 12 > app1End) break;
    const tag = readUInt16(buf, entryOffset, littleEndian);
    const count = readUInt32(buf, entryOffset + 4, littleEndian);
    if (tag === 0x0112) {
      orientation = readUInt16(buf, entryOffset + 8, littleEndian) || 1;
    } else if (tag === 0x0132 && !dateTaken) {
      dateTaken = parseAsciiTag(buf, tiffStart, entryOffset + 8, count, littleEndian);
    } else if (tag === 0x8769) {
      exifIfdRel = readUInt32(buf, entryOffset + 8, littleEndian);
    }
  }

  if (exifIfdRel > 0) {
    const exifStart = tiffStart + exifIfdRel;
    if (exifStart + 2 <= app1End) {
      const exifEntries = readUInt16(buf, exifStart, littleEndian);
      for (let i = 0; i < exifEntries; i++) {
        const entryOffset = exifStart + 2 + i * 12;
        if (entryOffset + 12 > app1End) break;
        const tag = readUInt16(buf, entryOffset, littleEndian);
        const count = readUInt32(buf, entryOffset + 4, littleEndian);
        if (tag === 0x9003) {
          const dt = parseAsciiTag(buf, tiffStart, entryOffset + 8, count, littleEndian);
          if (dt) dateTaken = dt;
          break;
        }
      }
    }
  }

  return { orientation, dateTaken };
}

function parseJpegInfo(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  let rawWidth = 0;
  let rawHeight = 0;
  let orientation = 1;
  let dateTaken = null;

  while (offset + 3 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset++;
      continue;
    }
    while (offset < buf.length && buf[offset] === 0xff) offset++;
    if (offset >= buf.length) break;

    const marker = buf[offset];
    offset++;
    if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

    if (offset + 2 > buf.length) break;
    const segLen = buf.readUInt16BE(offset);
    if (segLen < 2 || offset + segLen > buf.length) break;

    if (marker === 0xe1) {
      const exif = parseExifData(buf, offset + 2, offset + segLen);
      if (exif.orientation >= 1 && exif.orientation <= 8) orientation = exif.orientation;
      if (exif.dateTaken && !dateTaken) dateTaken = exif.dateTaken;
    } else if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc &&
      segLen >= 7
    ) {
      rawHeight = buf.readUInt16BE(offset + 3);
      rawWidth = buf.readUInt16BE(offset + 5);
    }

    offset += segLen;
    if (rawWidth > 0 && rawHeight > 0 && orientation >= 1 && dateTaken) {
      // Keep scanning until SOS if EXIF appeared before SOF; usually APP1 is first
    }
  }

  if (!rawWidth || !rawHeight) return null;
  const swapped = orientation >= 5 && orientation <= 8;
  return {
    width: swapped ? rawHeight : rawWidth,
    height: swapped ? rawWidth : rawHeight,
    dateTaken,
  };
}

function parsePngInfo(buf) {
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
      dateTaken: null,
    };
  }
  return null;
}

function parseGifInfo(buf) {
  if (buf.length >= 10 && buf.slice(0, 3).toString("ascii") === "GIF") {
    return {
      width: buf.readUInt16LE(6),
      height: buf.readUInt16LE(8),
      dateTaken: null,
    };
  }
  return null;
}

function parseWebpInfo(buf) {
  if (
    buf.length < 30 ||
    buf.slice(0, 4).toString("ascii") !== "RIFF" ||
    buf.slice(8, 12).toString("ascii") !== "WEBP"
  ) {
    return null;
  }
  const chunk = buf.slice(12, 16).toString("ascii");
  if (chunk === "VP8X" && buf.length >= 30) {
    const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width: w, height: h, dateTaken: null };
  }
  if (chunk === "VP8L" && buf.length >= 25) {
    const b0 = buf[21];
    const b1 = buf[22];
    const b2 = buf[23];
    const b3 = buf[24];
    const w = 1 + (((b1 & 0x3f) << 8) | b0);
    const h = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    return { width: w, height: h, dateTaken: null };
  }
  if (chunk === "VP8 " && buf.length >= 30) {
    const w = buf.readUInt16LE(26) & 0x3fff;
    const h = buf.readUInt16LE(28) & 0x3fff;
    return { width: w, height: h, dateTaken: null };
  }
  return null;
}

export function getImageMetadataFromBuffer(buffer, fallbackWidth = 0, fallbackHeight = 0) {
  const parsed =
    parseJpegInfo(buffer) ||
    parsePngInfo(buffer) ||
    parseWebpInfo(buffer) ||
    parseGifInfo(buffer);

  const width = parsed?.width || Number(fallbackWidth) || 0;
  const height = parsed?.height || Number(fallbackHeight) || 0;
  const pixels = width * height;
  const megapixels = pixels > 0 ? Number((pixels / 1_000_000).toFixed(1)) : 0;

  return {
    width,
    height,
    megapixels,
    resolutionTier: classifyResolution(width, height),
    orientation: classifyOrientation(width, height),
    dateTaken: parsed?.dateTaken || null,
  };
}

function formatExifDateLabel(dateTaken) {
  if (!dateTaken) return null;
  const m = String(dateTaken).match(/^(\d{4}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (!year || year < 2000 || year > 2035 || monthIdx < 0 || monthIdx > 11) return null;
  return `${months[monthIdx]} ${year}`;
}

function inferMimeFromExt(ext) {
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (ext === ".avif") return "image/avif";
  return "image/jpeg";
}

function sortPhotosByResolution(list) {
  return [...list].sort((a, b) => {
    const pixDiff = (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0);
    if (pixDiff !== 0) return pixDiff;
    return (b.sizeBytes || 0) - (a.sizeBytes || 0);
  });
}

function getUrlStem(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl) return "";
  const clean = rawUrl.split("?")[0];
  const base = path.basename(clean);
  return path.basename(base, path.extname(base));
}

function readJsonManifestFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return {
      hash: crypto.createHash("md5").update(raw).digest("hex"),
      uploadedPhotos: Array.isArray(parsed.uploadedPhotos) ? parsed.uploadedPhotos : [],
      slotAssignments:
        parsed.slotAssignments && typeof parsed.slotAssignments === "object"
          ? parsed.slotAssignments
          : {},
      deletedSeedIds: Array.isArray(parsed.deletedSeedIds)
        ? parsed.deletedSeedIds.map((id) => String(id || "").trim()).filter(Boolean)
        : [],
      appliedSeedHash: typeof parsed.appliedSeedHash === "string" ? parsed.appliedSeedHash : null,
    };
  } catch {
    return null;
  }
}

function readRawMediaJson() {
  ensureMediaDirs();
  const seed = readJsonManifestFile(MEDIA_SEED_FILE);
  const runtime = readJsonManifestFile(MEDIA_STATE_FILE);

  if (!runtime) {
    return {
      uploadedPhotos: seed?.uploadedPhotos ?? [],
      slotAssignments: seed?.slotAssignments ?? {},
      deletedSeedIds: [],
      appliedSeedHash: seed?.hash ?? null,
      seedChanged: Boolean(seed),
    };
  }

  const deletedSet = new Set(runtime.deletedSeedIds || []);

  if (seed && seed.hash !== runtime.appliedSeedHash) {
    // Seed catalog was updated via git pull: merge updated curated metadata and slots cleanly
    const byId = new Map();
    const byUrl = new Map();
    for (const photo of runtime.uploadedPhotos) {
      if (photo?.id) byId.set(photo.id, photo);
      if (photo?.url) byUrl.set(photo.url, photo);
    }
    for (const seedPhoto of seed.uploadedPhotos) {
      if (!seedPhoto?.url || (seedPhoto.id && deletedSet.has(seedPhoto.id))) continue;
      const prev =
        (seedPhoto.id && byId.get(seedPhoto.id)) ||
        byUrl.get(seedPhoto.url) ||
        null;
      if (prev?.isWebpSeedOnly) {
        const mergedWeb = {
          ...prev,
          name: seedPhoto.name || prev.name,
          identifiedTitle: seedPhoto.identifiedTitle || prev.identifiedTitle,
          aiCategory: seedPhoto.aiCategory || prev.aiCategory,
          aiLocation: seedPhoto.aiLocation || prev.aiLocation,
          aiSummary: seedPhoto.aiSummary || prev.aiSummary,
          matchedSlotKey: seedPhoto.matchedSlotKey || prev.matchedSlotKey,
          seedOriginalHash: seedPhoto.contentHash || prev.seedOriginalHash,
          seedOriginalBytes: seedPhoto.sizeBytes || prev.seedOriginalBytes,
        };
        byId.set(mergedWeb.id, mergedWeb);
        byUrl.set(mergedWeb.url, mergedWeb);
      } else if (prev) {
        const merged = { ...prev, ...seedPhoto };
        if (merged.id) byId.set(merged.id, merged);
        byUrl.set(merged.url, merged);
      } else {
        if (seedPhoto.id) byId.set(seedPhoto.id, seedPhoto);
        byUrl.set(seedPhoto.url, seedPhoto);
      }
    }
    return {
      uploadedPhotos: Array.from(byUrl.values()),
      slotAssignments: { ...runtime.slotAssignments, ...seed.slotAssignments },
      deletedSeedIds: runtime.deletedSeedIds,
      appliedSeedHash: seed.hash,
      seedChanged: true,
    };
  }

  return {
    uploadedPhotos: runtime.uploadedPhotos,
    slotAssignments: runtime.slotAssignments,
    deletedSeedIds: runtime.deletedSeedIds,
    appliedSeedHash: runtime.appliedSeedHash ?? seed?.hash ?? null,
    seedChanged: false,
  };
}

export function writeSiteMediaState(state) {
  ensureMediaDirs();
  const existingRuntime = readJsonManifestFile(MEDIA_STATE_FILE);
  const seed = readJsonManifestFile(MEDIA_SEED_FILE);
  const deletedSeedIds = Array.isArray(state?.deletedSeedIds)
    ? Array.from(new Set(state.deletedSeedIds.map((id) => String(id || "").trim()).filter(Boolean)))
    : existingRuntime?.deletedSeedIds ?? [];
  const payload = {
    uploadedPhotos: Array.isArray(state?.uploadedPhotos) ? state.uploadedPhotos : [],
    slotAssignments:
      state?.slotAssignments && typeof state.slotAssignments === "object"
        ? state.slotAssignments
        : {},
    deletedSeedIds,
    appliedSeedHash: state?.appliedSeedHash ?? existingRuntime?.appliedSeedHash ?? seed?.hash ?? undefined,
  };
  const tmpFile = `${MEDIA_STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), "utf8");
  fs.renameSync(tmpFile, MEDIA_STATE_FILE);
}

function getWebVariantMeta(photoOrId, fallbackUrl) {
  const urlStr = typeof photoOrId === "string" ? fallbackUrl : photoOrId?.url || fallbackUrl;
  const rawId = typeof photoOrId === "string" ? photoOrId : photoOrId?.id;
  const urlStem = urlStr
    ? path.basename(String(urlStr).split("?")[0], path.extname(String(urlStr).split("?")[0]))
    : "";
  const safeBase = String(rawId || urlStem || "").replace(/[^A-Za-z0-9_-]/g, "");
  if (!safeBase) return null;
  const webFilename = `${safeBase}.webp`;
  const webPath = path.resolve(WEB_UPLOADS_DIR, webFilename);
  if (!webPath.startsWith(WEB_UPLOADS_DIR + path.sep)) return null;
  return {
    safeBase,
    webFilename,
    webPath,
    webUrl: `/uploads/site-photos/web/${webFilename}`,
  };
}

function getExistingWebVariantInfo(photo) {
  const meta = getWebVariantMeta(photo);
  if (!meta) return null;
  try {
    if (!fs.existsSync(meta.webPath)) return null;
    const stat = fs.statSync(meta.webPath);
    if (!stat.isFile() || stat.size <= 0) return null;
    return {
      webUrl: meta.webUrl,
      webSizeBytes: stat.size,
      webPath: meta.webPath,
    };
  } catch {
    return null;
  }
}

function copySeedWebpIfPresent(photoOrId) {
  const meta = getWebVariantMeta(photoOrId);
  if (!meta) return false;
  try {
    if (fs.existsSync(meta.webPath)) {
      const existingStat = fs.statSync(meta.webPath);
      if (existingStat.isFile() && existingStat.size > 0) return false;
    }
    if (!fs.existsSync(SEED_WEBP_DIR)) return false;
    const seedPath = path.resolve(SEED_WEBP_DIR, meta.webFilename);
    if (!seedPath.startsWith(SEED_WEBP_DIR + path.sep) || !fs.existsSync(seedPath)) {
      return false;
    }
    const seedStat = fs.statSync(seedPath);
    if (!seedStat.isFile() || seedStat.size <= 0) return false;

    ensureMediaDirs();
    if (!meta.webPath.startsWith(WEB_UPLOADS_DIR + path.sep)) return false;
    const tmpFile = `${meta.webPath}.seed.${process.pid}.${Date.now()}.tmp`;
    fs.copyFileSync(seedPath, tmpFile);
    fs.renameSync(tmpFile, meta.webPath);
    return true;
  } catch {
    return false;
  }
}

function restoreSlotAssignmentsFromSeed(reconciledPhotos, slotAssignments, seed) {
  if (!seed?.slotAssignments || typeof seed.slotAssignments !== "object") return false;
  const byId = new Map();
  const byUrl = new Map();
  const byStem = new Map();
  for (const photo of reconciledPhotos) {
    if (photo?.id) byId.set(photo.id, photo);
    if (photo?.url) {
      byUrl.set(photo.url, photo);
      const stem = getUrlStem(photo.url);
      if (stem && !byStem.has(stem)) byStem.set(stem, photo);
    }
  }

  let restored = false;
  for (const [slotKey, seedSlot] of Object.entries(seed.slotAssignments)) {
    if (!seedSlot || typeof seedSlot !== "object" || slotAssignments[slotKey]) continue;
    const stem = seedSlot.publicUrl ? getUrlStem(seedSlot.publicUrl) : "";
    const matched =
      (seedSlot.uploadId && byId.get(seedSlot.uploadId)) ||
      (seedSlot.publicUrl && byUrl.get(seedSlot.publicUrl)) ||
      (stem && byStem.get(stem)) ||
      null;
    if (matched) {
      slotAssignments[slotKey] = {
        ...seedSlot,
        uploadId: matched.id,
        publicUrl: matched.url,
        webUrl: matched.webUrl || undefined,
      };
      restored = true;
    }
  }
  return restored;
}

/**
 * Reconciles UPLOADS_DIR & WEB_UPLOADS_DIR against site-media.runtime.json (seeded from site-media.json):
 * - Auto-copies missing pre-compressed 1600px WebP seed cards from backend/data/seed-webp/ into persistent storage
 * - Never writes to Git-tracked site-media.json so VPS git pulls remain conflict-free
 * - Preserves and restores curated seed metadata & slotAssignments by filename, ID, or MD5 contentHash
 * - Upgrades WebP-seeded records seamlessly in place if 4K originals are uploaded later
 * - Recovers unindexed unique images sitting on disk with EXIF-corrected dimensions
 */
export function reconcileSiteMediaState() {
  ensureMediaDirs();
  const seed = readJsonManifestFile(MEDIA_SEED_FILE);
  const rawState = readRawMediaJson();
  const slotAssignments = { ...rawState.slotAssignments };
  const deletedSeedIds = Array.isArray(rawState.deletedSeedIds) ? [...rawState.deletedSeedIds] : [];
  const deletedSeedIdSet = new Set(deletedSeedIds);

  const protectedUrls = new Set(PROTECTED_URLS);
  const protectedStems = new Set(Array.from(PROTECTED_URLS, (u) => getUrlStem(u)).filter(Boolean));
  for (const assigned of Object.values(slotAssignments)) {
    if (assigned?.publicUrl) {
      protectedUrls.add(assigned.publicUrl);
      const stem = getUrlStem(assigned.publicUrl);
      if (stem) protectedStems.add(stem);
    }
  }

  const existingByFilename = new Map();
  const existingById = new Map();
  for (const photo of rawState.uploadedPhotos) {
    if (photo?.id && !existingById.has(photo.id)) {
      existingById.set(photo.id, photo);
    }
    if (!photo?.url) continue;
    const fname = path.basename(photo.url);
    if (!photo.isWebpSeedOnly && !photo.url.startsWith("/uploads/site-photos/web/")) {
      if (!existingByFilename.has(fname)) {
        existingByFilename.set(fname, photo);
      }
    }
  }

  const seedByFilename = new Map();
  const seedByHash = new Map();
  for (const seedPhoto of seed?.uploadedPhotos ?? []) {
    if (seedPhoto?.url) {
      const fname = path.basename(seedPhoto.url);
      if (!seedByFilename.has(fname)) seedByFilename.set(fname, seedPhoto);
    }
    if (seedPhoto?.contentHash && !seedByHash.has(seedPhoto.contentHash)) {
      seedByHash.set(seedPhoto.contentHash, seedPhoto);
    }
  }

  const diskEntries = fs
    .readdirSync(UPLOADS_DIR)
    .filter((f) => !f.startsWith(".") && IMAGE_EXTENSIONS.has(path.extname(f).toLowerCase()))
    .map((filename) => {
      const fullPath = path.join(UPLOADS_DIR, filename);
      const stat = fs.statSync(fullPath);
      const stem = path.basename(filename, path.extname(filename));
      return {
        filename,
        stem,
        fullPath,
        mtimeMs: stat.mtimeMs,
        mtimeIso: stat.mtime.toISOString(),
        isIndexed: existingByFilename.has(filename),
        isProtected:
          protectedUrls.has(`/uploads/site-photos/${filename}`) || protectedStems.has(stem),
      };
    })
    .filter((entry) => {
      try {
        return fs.statSync(entry.fullPath).isFile();
      } catch {
        return false;
      }
    })
    .sort((a, b) => {
      if (a.isIndexed !== b.isIndexed) return a.isIndexed ? -1 : 1;
      if (a.isProtected !== b.isProtected) return a.isProtected ? -1 : 1;
      return a.mtimeMs - b.mtimeMs;
    });

  let changed = false;
  const seenHashes = new Map();
  const seenIds = new Set();
  const reconciled = [];
  let recoveredCount = 0;

  for (const entry of diskEntries) {
    const buffer = fs.readFileSync(entry.fullPath);
    if (!buffer.length) continue;

    const contentHash = crypto.createHash("md5").update(buffer).digest("hex");
    const ext = path.extname(entry.filename).toLowerCase() || ".jpg";
    const seedMatch = seedByFilename.get(entry.filename) || seedByHash.get(contentHash) || null;
    const existing =
      existingByFilename.get(entry.filename) ||
      (seedMatch?.id ? existingById.get(seedMatch.id) : null) ||
      existingById.get(entry.stem) ||
      null;

    if (seenHashes.has(contentHash) && !entry.isProtected && !entry.isIndexed) {
      // Unindexed duplicate of an already-kept unique image -> remove duplicate file safely
      try {
        fs.unlinkSync(entry.fullPath);
        changed = true;
      } catch {
        // ignore unlink errors
      }
      continue;
    }

    if (existing) {
      const expectedUrl = `/uploads/site-photos/${entry.filename}`;
      const wasSeedOnly = Boolean(existing.isWebpSeedOnly || existing.url !== expectedUrl);

      // Copy matching prebuilt WebP from Git seed if not yet present on disk
      let webInfo = getExistingWebVariantInfo({ id: existing.id, url: expectedUrl });
      if (!webInfo && copySeedWebpIfPresent({ id: existing.id, url: expectedUrl })) {
        webInfo = getExistingWebVariantInfo({ id: existing.id, url: expectedUrl });
      }

      const needsMeta =
        wasSeedOnly ||
        !existing.contentHash ||
        !existing.width ||
        !existing.height ||
        !existing.orientation ||
        !existing.resolutionTier;

      const needsSeedMeta =
        seedMatch &&
        ((!existing.identifiedTitle && seedMatch.identifiedTitle) ||
          (!existing.aiCategory && seedMatch.aiCategory) ||
          (!existing.aiLocation && seedMatch.aiLocation) ||
          (!existing.aiSummary && seedMatch.aiSummary) ||
          (!existing.matchedSlotKey && seedMatch.matchedSlotKey));

      const needsWebSync = webInfo
        ? existing.webUrl !== webInfo.webUrl || existing.webSizeBytes !== webInfo.webSizeBytes
        : Boolean(
            (existing.webUrl && existing.webUrl.startsWith("/uploads/site-photos/web/")) ||
              existing.webSizeBytes
          );

      let updated = existing;
      if (needsMeta || needsSeedMeta || needsWebSync) {
        const meta = needsMeta
          ? getImageMetadataFromBuffer(buffer, existing.width, existing.height)
          : null;
        updated = {
          ...existing,
          contentHash,
          mimeType: wasSeedOnly ? inferMimeFromExt(ext) : existing.mimeType || inferMimeFromExt(ext),
          sizeBytes: wasSeedOnly ? buffer.length : existing.sizeBytes || buffer.length,
          width: meta?.width || existing.width || 0,
          height: meta?.height || existing.height || 0,
          megapixels: meta?.megapixels || existing.megapixels || 0,
          resolutionTier: meta?.resolutionTier || existing.resolutionTier || "Standard",
          orientation: meta?.orientation || existing.orientation || "landscape",
          url: expectedUrl,
          isWebpSeedOnly: undefined,
          seedOriginalHash: undefined,
          seedOriginalBytes: undefined,
          name:
            !existing.identifiedTitle && seedMatch?.name
              ? seedMatch.name
              : existing.name,
          identifiedTitle: existing.identifiedTitle || seedMatch?.identifiedTitle || undefined,
          aiCategory: existing.aiCategory || seedMatch?.aiCategory || undefined,
          aiLocation: existing.aiLocation || seedMatch?.aiLocation || undefined,
          aiSummary: existing.aiSummary || seedMatch?.aiSummary || undefined,
          matchedSlotKey: existing.matchedSlotKey || seedMatch?.matchedSlotKey || undefined,
          webUrl: webInfo ? webInfo.webUrl : undefined,
          webSizeBytes: webInfo ? webInfo.webSizeBytes : undefined,
        };
        changed = true;
      }

      if (!seenHashes.has(contentHash)) {
        seenHashes.set(contentHash, updated);
        seenIds.add(updated.id);
        reconciled.push(updated);
      } else if (entry.isProtected) {
        seenIds.add(updated.id);
        reconciled.push(updated);
      } else {
        // Duplicate of a protected/earlier indexed entry; keep state clean by preferring earlier record
        try {
          fs.unlinkSync(entry.fullPath);
        } catch {
          // ignore
        }
        changed = true;
      }
      continue;
    }

    // Recover unindexed unique file on disk (restoring curated seed metadata if contentHash matches)
    recoveredCount++;
    const meta = getImageMetadataFromBuffer(buffer);
    const dateLabel = formatExifDateLabel(meta.dateTaken);
    const baseId = entry.stem;
    const cleanTitle =
      seedMatch?.name ||
      (dateLabel
        ? `India Travel Moment (${dateLabel}) #${String(recoveredCount).padStart(2, "0")}${ext}`
        : `India Travel Moment #${String(recoveredCount).padStart(2, "0")}${ext}`);
    const resolvedId =
      seedMatch?.id && path.basename(seedMatch.url || "") === entry.filename ? seedMatch.id : baseId;
    const recoveredUrl = `/uploads/site-photos/${entry.filename}`;
    let webInfo = getExistingWebVariantInfo({ id: resolvedId, url: recoveredUrl });
    if (!webInfo && copySeedWebpIfPresent({ id: resolvedId, url: recoveredUrl })) {
      webInfo = getExistingWebVariantInfo({ id: resolvedId, url: recoveredUrl });
    }

    const record = {
      id: resolvedId,
      contentHash,
      name: cleanTitle,
      identifiedTitle: seedMatch?.identifiedTitle || undefined,
      aiCategory: seedMatch?.aiCategory || undefined,
      aiLocation: seedMatch?.aiLocation || undefined,
      aiSummary: seedMatch?.aiSummary || undefined,
      matchedSlotKey: seedMatch?.matchedSlotKey || undefined,
      mimeType: inferMimeFromExt(ext),
      sizeBytes: buffer.length,
      width: meta.width,
      height: meta.height,
      megapixels: meta.megapixels,
      resolutionTier: meta.resolutionTier,
      orientation: meta.orientation,
      url: recoveredUrl,
      webUrl: webInfo ? webInfo.webUrl : undefined,
      webSizeBytes: webInfo ? webInfo.webSizeBytes : undefined,
      source: seedMatch?.source || "upload",
      createdTime: seedMatch?.createdTime || entry.mtimeIso,
    };

    seenHashes.set(contentHash, record);
    seenIds.add(record.id);
    reconciled.push(record);
    changed = true;
  }

  // Hydrate missing curated photos from Git-tracked WebP seeds (without duplicating 4K originals or resurrecting deleted IDs)
  for (const seedPhoto of seed?.uploadedPhotos ?? []) {
    if (!seedPhoto?.id) continue;
    if (seenIds.has(seedPhoto.id) || deletedSeedIdSet.has(seedPhoto.id)) continue;
    if (seedPhoto.contentHash && seenHashes.has(seedPhoto.contentHash)) continue;

    let webInfo = getExistingWebVariantInfo({ id: seedPhoto.id });
    if (!webInfo) {
      const copied = copySeedWebpIfPresent({ id: seedPhoto.id });
      if (copied) {
        webInfo = getExistingWebVariantInfo({ id: seedPhoto.id });
        changed = true;
      }
    }
    if (!webInfo) continue;

    const existingWeb = existingById.get(seedPhoto.id);
    let webHash =
      existingWeb?.isWebpSeedOnly &&
      existingWeb?.webSizeBytes === webInfo.webSizeBytes &&
      existingWeb?.contentHash
        ? existingWeb.contentHash
        : null;
    if (!webHash) {
      try {
        webHash = crypto.createHash("md5").update(fs.readFileSync(webInfo.webPath)).digest("hex");
      } catch {
        webHash = crypto.createHash("md5").update(seedPhoto.id).digest("hex");
      }
    }

    const webRecord = {
      id: seedPhoto.id,
      contentHash: webHash,
      seedOriginalHash: seedPhoto.contentHash || existingWeb?.seedOriginalHash || undefined,
      seedOriginalBytes: seedPhoto.sizeBytes || existingWeb?.seedOriginalBytes || undefined,
      isWebpSeedOnly: true,
      driveFileId: existingWeb?.driveFileId || seedPhoto.driveFileId || undefined,
      googlePhotosUrl: existingWeb?.googlePhotosUrl || seedPhoto.googlePhotosUrl || undefined,
      name:
        existingWeb?.identifiedTitle && existingWeb?.name
          ? existingWeb.name
          : seedPhoto.name,
      identifiedTitle: existingWeb?.identifiedTitle || seedPhoto.identifiedTitle || undefined,
      aiCategory: existingWeb?.aiCategory || seedPhoto.aiCategory || undefined,
      aiLocation: existingWeb?.aiLocation || seedPhoto.aiLocation || undefined,
      aiSummary: existingWeb?.aiSummary || seedPhoto.aiSummary || undefined,
      matchedSlotKey: existingWeb?.matchedSlotKey || seedPhoto.matchedSlotKey || undefined,
      mimeType: "image/webp",
      sizeBytes: webInfo.webSizeBytes,
      width: existingWeb?.width || seedPhoto.width || 0,
      height: existingWeb?.height || seedPhoto.height || 0,
      megapixels: existingWeb?.megapixels || seedPhoto.megapixels || 0,
      resolutionTier: existingWeb?.resolutionTier || seedPhoto.resolutionTier || "Standard",
      orientation: existingWeb?.orientation || seedPhoto.orientation || "landscape",
      url: webInfo.webUrl,
      webUrl: webInfo.webUrl,
      webSizeBytes: webInfo.webSizeBytes,
      source: existingWeb?.source || seedPhoto.source || "upload",
      createdTime: existingWeb?.createdTime || seedPhoto.createdTime || new Date().toISOString(),
    };

    if (
      !existingWeb ||
      !existingWeb.isWebpSeedOnly ||
      existingWeb.url !== webRecord.url ||
      existingWeb.webUrl !== webRecord.webUrl ||
      existingWeb.webSizeBytes !== webRecord.webSizeBytes ||
      existingWeb.contentHash !== webRecord.contentHash ||
      existingWeb.seedOriginalHash !== webRecord.seedOriginalHash
    ) {
      changed = true;
    }

    seenIds.add(webRecord.id);
    reconciled.push(webRecord);
  }

  // Detect any indexed items whose backing file vanished
  if (reconciled.length !== rawState.uploadedPhotos.length) {
    changed = true;
  }

  // Prune stale slotAssignments referencing missing local /uploads/site-photos/ files & migrate/sync webUrl
  const photosById = new Map(reconciled.map((p) => [p.id, p]));
  const photosByUrl = new Map(reconciled.map((p) => [p.url, p]));
  const photosByStem = new Map();
  for (const photo of reconciled) {
    const stem = getUrlStem(photo.url);
    if (stem && !photosByStem.has(stem)) photosByStem.set(stem, photo);
  }

  for (const [slotKey, assigned] of Object.entries(slotAssignments)) {
    const pubUrl = assigned?.publicUrl;
    const stem = pubUrl ? getUrlStem(pubUrl) : "";
    const matched =
      (assigned?.uploadId && photosById.get(assigned.uploadId)) ||
      (pubUrl && photosByUrl.get(pubUrl)) ||
      (typeof pubUrl === "string" && pubUrl.startsWith("/uploads/site-photos/") && stem
        ? photosByStem.get(stem)
        : null) ||
      null;

    if (typeof pubUrl === "string" && pubUrl.startsWith("/uploads/site-photos/") && !matched) {
      delete slotAssignments[slotKey];
      changed = true;
      continue;
    }

    if (matched) {
      const nextWebUrl = matched.webUrl || undefined;
      if (
        assigned.publicUrl !== matched.url ||
        assigned.uploadId !== matched.id ||
        assigned.webUrl !== nextWebUrl
      ) {
        slotAssignments[slotKey] = {
          ...assigned,
          uploadId: matched.id,
          publicUrl: matched.url,
          webUrl: nextWebUrl,
        };
        changed = true;
      }
    }
  }

  if (restoreSlotAssignmentsFromSeed(reconciled, slotAssignments, seed)) {
    changed = true;
  }

  const sorted = sortPhotosByResolution(reconciled);
  const nextState = {
    uploadedPhotos: sorted,
    slotAssignments,
    deletedSeedIds,
    appliedSeedHash: rawState.appliedSeedHash ?? undefined,
  };

  if (changed || rawState.seedChanged || !fs.existsSync(MEDIA_STATE_FILE)) {
    writeSiteMediaState(nextState);
  }

  return nextState;
}

export function readSiteMediaState() {
  return reconcileSiteMediaState();
}

export async function getActiveSiteMediaState({ bypassCache = false } = {}) {
  const cfg = getVpsConfig();
  if (!cfg.configured) {
    return {
      ...readSiteMediaState(),
      storageMode: "local-fallback",
      vpsHost: cfg.vpsHost,
      vpsError: cfg.error || null,
    };
  }

  try {
    const manifest = await fetchVpsManifest({ bypassCache });
    return {
      ...manifest,
      storageMode: "vps-connected",
      vpsHost: cfg.vpsHost,
      vpsError: null,
    };
  } catch (err) {
    return {
      ...readSiteMediaState(),
      storageMode: "vps-error",
      vpsHost: cfg.vpsHost,
      vpsError: err?.message || "Could not reach VPS media storage.",
    };
  }
}

export function saveUploadedSitePhoto({
  filename = "photo.jpg",
  mimeType = "image/jpeg",
  buffer,
  width = 0,
  height = 0,
  driveFileId,
  googlePhotosUrl,
  originalHash,
  source = "upload",
  identifiedTitle,
  aiCategory,
  aiLocation,
  aiSummary,
  matchedSlotKey,
}) {
  const state = readSiteMediaState();
  const seed = readJsonManifestFile(MEDIA_SEED_FILE);
  const cleanOriginalHash =
    typeof originalHash === "string" && /^[a-f0-9]{32}$/i.test(originalHash.trim())
      ? originalHash.trim().toLowerCase()
      : undefined;

  if (driveFileId) {
    const existingByDrive = state.uploadedPhotos.find((p) => p.driveFileId === driveFileId);
    if (existingByDrive) {
      return { photo: existingByDrive, deduplicated: true };
    }
  }
  if (googlePhotosUrl) {
    const existingByGp = state.uploadedPhotos.find((p) => p.googlePhotosUrl === googlePhotosUrl);
    if (existingByGp) {
      return { photo: existingByGp, deduplicated: true };
    }
  }

  const contentHash = crypto.createHash("md5").update(buffer).digest("hex");
  const existingByHash = state.uploadedPhotos.find(
    (p) =>
      p.contentHash === contentHash ||
      (cleanOriginalHash && (p.originalHash === cleanOriginalHash || p.contentHash === cleanOriginalHash))
  );
  if (existingByHash) {
    let mutated = false;
    if (cleanOriginalHash && !existingByHash.originalHash) {
      existingByHash.originalHash = cleanOriginalHash;
      mutated = true;
    }
    if (driveFileId && !existingByHash.driveFileId) {
      existingByHash.driveFileId = driveFileId;
      mutated = true;
    }
    if (googlePhotosUrl && !existingByHash.googlePhotosUrl) {
      existingByHash.googlePhotosUrl = googlePhotosUrl;
      mutated = true;
    }
    if (identifiedTitle && existingByHash.identifiedTitle !== identifiedTitle) {
      existingByHash.identifiedTitle = identifiedTitle;
      if (filename) existingByHash.name = String(filename).slice(0, 180);
      mutated = true;
    }
    if (aiCategory && existingByHash.aiCategory !== aiCategory) {
      existingByHash.aiCategory = aiCategory;
      mutated = true;
    }
    if (aiLocation && existingByHash.aiLocation !== aiLocation) {
      existingByHash.aiLocation = aiLocation;
      mutated = true;
    }
    if (aiSummary && existingByHash.aiSummary !== aiSummary) {
      existingByHash.aiSummary = aiSummary;
      mutated = true;
    }
    if (matchedSlotKey && existingByHash.matchedSlotKey !== matchedSlotKey) {
      existingByHash.matchedSlotKey = matchedSlotKey;
      mutated = true;
    }
    if (mutated) {
      writeSiteMediaState(state);
    }
    return { photo: existingByHash, deduplicated: true };
  }

  const seedMatch =
    seed?.uploadedPhotos?.find(
      (p) =>
        p.contentHash === contentHash ||
        (cleanOriginalHash && p.contentHash === cleanOriginalHash)
    ) || null;
  const webpSeedUpgradeTarget =
    state.uploadedPhotos.find(
      (p) =>
        p.isWebpSeedOnly &&
        ((seedMatch && p.id === seedMatch.id) ||
          (p.seedOriginalHash &&
            (p.seedOriginalHash === contentHash ||
              (cleanOriginalHash && p.seedOriginalHash === cleanOriginalHash))))
    ) || null;

  const ext = sanitizeExtension(filename, mimeType);
  const seedBasename = seedMatch?.url ? path.basename(seedMatch.url) : "";
  const id = webpSeedUpgradeTarget?.id || seedMatch?.id || crypto.randomUUID();
  const diskFilename =
    seedBasename && IMAGE_EXTENSIONS.has(path.extname(seedBasename).toLowerCase())
      ? seedBasename
      : `${id}${ext}`;

  ensureMediaDirs();
  const targetPath = path.resolve(UPLOADS_DIR, diskFilename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error("Invalid upload target path");
  }
  fs.writeFileSync(targetPath, buffer);

  const meta = getImageMetadataFromBuffer(buffer, width, height);
  const existingWeb = getExistingWebVariantInfo({ id, url: `/uploads/site-photos/${diskFilename}` });
  const photoRecord = {
    id,
    contentHash,
    originalHash: cleanOriginalHash,
    driveFileId: driveFileId || webpSeedUpgradeTarget?.driveFileId || undefined,
    googlePhotosUrl: googlePhotosUrl || webpSeedUpgradeTarget?.googlePhotosUrl || undefined,
    name: String(
      identifiedTitle ? filename : seedMatch?.name || webpSeedUpgradeTarget?.name || filename
    ).slice(0, 180),
    identifiedTitle:
      identifiedTitle || seedMatch?.identifiedTitle || webpSeedUpgradeTarget?.identifiedTitle || undefined,
    aiCategory: aiCategory || seedMatch?.aiCategory || webpSeedUpgradeTarget?.aiCategory || undefined,
    aiLocation: aiLocation || seedMatch?.aiLocation || webpSeedUpgradeTarget?.aiLocation || undefined,
    aiSummary: aiSummary || seedMatch?.aiSummary || webpSeedUpgradeTarget?.aiSummary || undefined,
    matchedSlotKey:
      matchedSlotKey || seedMatch?.matchedSlotKey || webpSeedUpgradeTarget?.matchedSlotKey || undefined,
    mimeType: String(mimeType),
    sizeBytes: buffer.length,
    width: meta.width,
    height: meta.height,
    megapixels: meta.megapixels,
    resolutionTier: meta.resolutionTier,
    orientation: meta.orientation,
    url: `/uploads/site-photos/${diskFilename}`,
    webUrl: existingWeb ? existingWeb.webUrl : undefined,
    webSizeBytes: existingWeb ? existingWeb.webSizeBytes : undefined,
    source,
    createdTime: seedMatch?.createdTime || webpSeedUpgradeTarget?.createdTime || new Date().toISOString(),
  };

  if (Array.isArray(state.deletedSeedIds)) {
    state.deletedSeedIds = state.deletedSeedIds.filter((deletedId) => deletedId !== id);
  }
  for (const [slotKey, assigned] of Object.entries(state.slotAssignments || {})) {
    if (!assigned) continue;
    const assignedStem = assigned.publicUrl ? getUrlStem(assigned.publicUrl) : "";
    if (assigned.uploadId === id || assignedStem === id) {
      state.slotAssignments[slotKey] = {
        ...assigned,
        uploadId: id,
        publicUrl: photoRecord.url,
        webUrl: existingWeb ? existingWeb.webUrl : assigned.webUrl,
      };
    }
  }

  state.uploadedPhotos = sortPhotosByResolution([
    photoRecord,
    ...state.uploadedPhotos.filter((p) => p.id !== id),
  ]);
  restoreSlotAssignmentsFromSeed(state.uploadedPhotos, state.slotAssignments, seed);
  writeSiteMediaState(state);
  return { photo: photoRecord, deduplicated: false };
}

let stateWriteQueue = Promise.resolve();
function enqueueStateUpdate(updater) {
  stateWriteQueue = stateWriteQueue
    .catch(() => {})
    .then(async () => updater());
  return stateWriteQueue;
}

async function encodeWebpBuffer(inputBuffer, sourceFilePath = null) {
  if (!detectImageSignature(inputBuffer)) {
    throw new Error("Invalid image signature; skipping WebP generation");
  }
  try {
    return await sharp(inputBuffer, { failOn: "none" })
      .rotate()
      .resize({
        width: WEBP_MAX_DIMENSION,
        height: WEBP_MAX_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: WEBP_QUALITY, effort: 4 })
      .toBuffer();
  } catch (sharpErr) {
    if (
      sourceFilePath &&
      sourceFilePath.startsWith(UPLOADS_DIR + path.sep) &&
      fs.existsSync(sourceFilePath)
    ) {
      const tmpOut = path.resolve(
        WEB_UPLOADS_DIR,
        `fallback.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}.webp`
      );
      if (tmpOut.startsWith(WEB_UPLOADS_DIR + path.sep)) {
        try {
          await execFileAsync("convert", [
            `${sourceFilePath}[0]`,
            "-auto-orient",
            "-resize",
            `${WEBP_MAX_DIMENSION}x${WEBP_MAX_DIMENSION}>`,
            "-quality",
            String(WEBP_QUALITY),
            tmpOut,
          ]);
          const outBuf = fs.readFileSync(tmpOut);
          fs.unlinkSync(tmpOut);
          if (outBuf.length > 0) return outBuf;
        } catch {
          try {
            if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
          } catch {
            // ignore cleanup errors
          }
        }
      }
    }
    throw sharpErr;
  }
}

function writeWebpAtomic(webPath, webpBuffer) {
  ensureMediaDirs();
  if (!webPath.startsWith(WEB_UPLOADS_DIR + path.sep)) {
    throw new Error("Invalid WebP output path");
  }
  const tmpFile = `${webPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, webpBuffer);
  fs.renameSync(tmpFile, webPath);
}

export async function optimizePhotoWebp(photoOrId, { force = false, inputBuffer = null } = {}) {
  ensureMediaDirs();
  const targetId = typeof photoOrId === "string" ? photoOrId : photoOrId?.id;
  const initialState = readSiteMediaState();
  const target =
    (targetId && initialState.uploadedPhotos.find((p) => p.id === targetId)) ||
    (typeof photoOrId === "object" ? photoOrId : null);

  if (!target?.url || !target.url.startsWith("/uploads/site-photos/")) {
    return { photo: target || null, skipped: true };
  }

  const webMeta = getWebVariantMeta(target);
  if (!webMeta) {
    return { photo: target, skipped: true };
  }

  const isSeedOnlyWebp = Boolean(
    target.isWebpSeedOnly || target.url.startsWith("/uploads/site-photos/web/")
  );

  if (!force || isSeedOnlyWebp) {
    const existingWeb = getExistingWebVariantInfo(target);
    if (existingWeb) {
      if (target.webUrl !== existingWeb.webUrl || target.webSizeBytes !== existingWeb.webSizeBytes) {
        const updatedPhoto = await applyWebpMetadataUpdates([
          { id: target.id, webUrl: existingWeb.webUrl, webSizeBytes: existingWeb.webSizeBytes },
        ]);
        return { photo: updatedPhoto.get(target.id) || { ...target, ...existingWeb }, skipped: true };
      }
      return { photo: target, skipped: true };
    }
  }

  if (isSeedOnlyWebp) {
    return { photo: target, skipped: true };
  }

  const sourceFilename = path.basename(target.url.split("?")[0]);
  const sourcePath = path.resolve(UPLOADS_DIR, sourceFilename);
  if (!sourcePath.startsWith(UPLOADS_DIR + path.sep) || (!inputBuffer && !fs.existsSync(sourcePath))) {
    return { photo: target, skipped: true };
  }

  const buffer = inputBuffer || fs.readFileSync(sourcePath);
  const webpBuffer = await encodeWebpBuffer(buffer, sourcePath);
  writeWebpAtomic(webMeta.webPath, webpBuffer);

  const webSizeBytes = webpBuffer.length;
  const updatedMap = await applyWebpMetadataUpdates([
    { id: target.id, webUrl: webMeta.webUrl, webSizeBytes },
  ]);

  return {
    photo: updatedMap.get(target.id) || { ...target, webUrl: webMeta.webUrl, webSizeBytes },
    skipped: false,
    savedBytes: Math.max(0, (target.sizeBytes || buffer.length) - webSizeBytes),
  };
}

async function applyWebpMetadataUpdates(updates) {
  const resultMap = new Map();
  if (!updates || updates.length === 0) return resultMap;

  const byId = new Map(updates.map((u) => [u.id, u]));
  await enqueueStateUpdate(() => {
    const state = readSiteMediaState();
    let changed = false;
    state.uploadedPhotos = state.uploadedPhotos.map((p) => {
      const upd = byId.get(p.id);
      if (!upd) return p;
      const next = {
        ...p,
        webUrl: upd.webUrl,
        webSizeBytes: upd.webSizeBytes,
      };
      resultMap.set(p.id, next);
      if (p.webUrl !== upd.webUrl || p.webSizeBytes !== upd.webSizeBytes) {
        changed = true;
      }
      return next;
    });

    for (const [slotKey, assigned] of Object.entries(state.slotAssignments || {})) {
      if (!assigned) continue;
      const upd =
        (assigned.uploadId && byId.get(assigned.uploadId)) ||
        updates.find((u) => {
          const matchedPhoto = resultMap.get(u.id);
          return matchedPhoto && matchedPhoto.url === assigned.publicUrl;
        });
      if (upd && assigned.webUrl !== upd.webUrl) {
        state.slotAssignments[slotKey] = {
          ...assigned,
          webUrl: upd.webUrl,
        };
        changed = true;
      }
    }

    if (changed) {
      writeSiteMediaState(state);
    }
  });
  return resultMap;
}

let activeOptimizationPromise = null;
let optimizationRunning = false;
let lastOptimizationSummary = null;

export function getOptimizationStatus() {
  return {
    isOptimizingWebp: optimizationRunning,
    lastOptimizationSummary,
  };
}

export async function ensureAllWebpVariants({ force = false, maxConcurrency = 2 } = {}) {
  if (activeOptimizationPromise) {
    return activeOptimizationPromise;
  }

  activeOptimizationPromise = (async () => {
    optimizationRunning = true;
    try {
      ensureMediaDirs();
      const state = readSiteMediaState();
      const candidates = state.uploadedPhotos.filter((p) => {
        if (!p?.url || !p.url.startsWith("/uploads/site-photos/")) return false;
        if (p.isWebpSeedOnly || p.url.startsWith("/uploads/site-photos/web/")) return false;
        if (force) return true;
        return !getExistingWebVariantInfo(p);
      });

      let generatedCount = 0;
      let skippedCount = 0;
      let failedCount = 0;
      let savedBytes = 0;
      const batchUpdates = [];
      const workerCount = Math.max(1, Math.min(3, Number(maxConcurrency) || 2));

      for (let i = 0; i < candidates.length; i += workerCount) {
        const chunk = candidates.slice(i, i + workerCount);
        const results = await Promise.all(
          chunk.map(async (photo) => {
            try {
              const webMeta = getWebVariantMeta(photo);
              if (!webMeta) return { status: "skipped" };
              const sourceFilename = path.basename(photo.url.split("?")[0]);
              const sourcePath = path.resolve(UPLOADS_DIR, sourceFilename);
              if (!sourcePath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(sourcePath)) {
                return { status: "skipped" };
              }
              const origBuf = fs.readFileSync(sourcePath);
              const webpBuf = await encodeWebpBuffer(origBuf, sourcePath);
              writeWebpAtomic(webMeta.webPath, webpBuf);
              return {
                status: "generated",
                id: photo.id,
                webUrl: webMeta.webUrl,
                webSizeBytes: webpBuf.length,
                saved: Math.max(0, (photo.sizeBytes || origBuf.length) - webpBuf.length),
              };
            } catch (err) {
              console.warn(`[WebP] Failed to optimize ${photo?.id}:`, err?.message || err);
              return { status: "failed" };
            }
          })
        );

        for (const res of results) {
          if (res.status === "generated") {
            generatedCount++;
            savedBytes += res.saved;
            batchUpdates.push({
              id: res.id,
              webUrl: res.webUrl,
              webSizeBytes: res.webSizeBytes,
            });
          } else if (res.status === "failed") {
            failedCount++;
          } else {
            skippedCount++;
          }
        }

        if (batchUpdates.length >= 6) {
          await applyWebpMetadataUpdates(batchUpdates.splice(0, batchUpdates.length));
        }
      }

      if (batchUpdates.length > 0) {
        await applyWebpMetadataUpdates(batchUpdates.splice(0, batchUpdates.length));
      }

      const finalState = readSiteMediaState();
      lastOptimizationSummary = {
        totalCandidates: candidates.length,
        generatedCount,
        skippedCount,
        failedCount,
        savedBytes,
        completedAt: new Date().toISOString(),
      };
      if (generatedCount > 0) {
        console.log(
          `[WebP] Generated ${generatedCount} 1600px card(s), saved ${(savedBytes / (1024 * 1024)).toFixed(1)} MB.`
        );
      }
      return {
        ...lastOptimizationSummary,
        diagnostics: getMediaDiagnostics(finalState),
        state: finalState,
      };
    } finally {
      optimizationRunning = false;
      activeOptimizationPromise = null;
    }
  })();

  return activeOptimizationPromise;
}

let startupScheduled = false;
export function scheduleBackgroundWebpOptimization(delayMs = 1500) {
  if (startupScheduled) return;
  startupScheduled = true;
  const timer = setTimeout(() => {
    void ensureAllWebpVariants().catch((err) => {
      console.warn("[WebP] Background startup optimization error:", err?.message || err);
    });
  }, delayMs);
  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

export function findExistingMediaHashes(hashes = []) {
  const state = readSiteMediaState();
  const known = new Set();
  for (const photo of state.uploadedPhotos) {
    if (photo?.contentHash) known.add(String(photo.contentHash).toLowerCase());
    if (photo?.originalHash) known.add(String(photo.originalHash).toLowerCase());
  }
  const matched = [];
  for (const h of hashes) {
    const clean = String(h || "").trim().toLowerCase();
    if (/^[a-f0-9]{32}$/.test(clean) && known.has(clean)) {
      matched.push(clean);
    }
  }
  return {
    existingHashes: Array.from(new Set(matched)),
    activePhotoCount: state.uploadedPhotos.length,
  };
}

export function getMediaDiagnostics(activeState) {
  ensureMediaDirs();
  const seed = readJsonManifestFile(MEDIA_SEED_FILE);
  const state = activeState ?? readSiteMediaState();
  let uploadsWritable = false;
  try {
    fs.accessSync(UPLOADS_DIR, fs.constants.W_OK);
    uploadsWritable = true;
  } catch {
    uploadsWritable = false;
  }

  let originalFileCount = 0;
  try {
    originalFileCount = fs
      .readdirSync(UPLOADS_DIR)
      .filter((f) => {
        if (f.startsWith(".") || !IMAGE_EXTENSIONS.has(path.extname(f).toLowerCase())) return false;
        try {
          return fs.statSync(path.join(UPLOADS_DIR, f)).isFile();
        } catch {
          return false;
        }
      }).length;
  } catch {
    originalFileCount = 0;
  }

  const photos = Array.isArray(state?.uploadedPhotos) ? state.uploadedPhotos : [];
  let optimizedCount = 0;
  let pendingOptimizationCount = 0;
  let webpSeedOnlyCount = 0;
  let totalOriginalBytes = 0;
  let totalWebBytes = 0;
  let optimizedOriginalBytes = 0;

  for (const photo of photos) {
    const origBytes = Number(photo?.sizeBytes) || 0;
    const webBytes = Number(photo?.webSizeBytes) || 0;
    const isSeedOnly = Boolean(
      photo?.isWebpSeedOnly ||
        (typeof photo?.url === "string" && photo.url.startsWith("/uploads/site-photos/web/"))
    );
    if (isSeedOnly) {
      webpSeedOnlyCount++;
    }
    totalOriginalBytes += origBytes;
    if (photo?.webUrl) {
      optimizedCount++;
      totalWebBytes += webBytes;
      if (webBytes > 0 && !isSeedOnly) {
        optimizedOriginalBytes += origBytes;
      }
    } else {
      pendingOptimizationCount++;
    }
  }

  const diskFileCount = originalFileCount > 0 ? originalFileCount : optimizedCount;
  const isProduction = process.env.NODE_ENV === "production";
  return {
    isProduction,
    runtimeMode: isProduction ? "production" : "development",
    storageKind: USING_EXTERNAL_STORAGE ? "external-persistent" : "project-local",
    uploadsWritable,
    seedCount: seed?.uploadedPhotos?.length ?? 0,
    activePhotoCount: photos.length,
    diskFileCount,
    originalFileCount,
    webpSeedOnlyCount,
    samplePhotoUrl: photos?.[0]?.url || null,
    optimizedCount,
    pendingOptimizationCount,
    totalOriginalBytes,
    totalWebBytes,
    optimizedOriginalBytes,
    isOptimizingWebp: optimizationRunning,
  };
}

export function updateSiteMediaSlots(slotAssignments) {
  const state = readSiteMediaState();
  const byId = new Map(state.uploadedPhotos.map((p) => [p.id, p]));
  const byUrl = new Map(state.uploadedPhotos.map((p) => [p.url, p]));
  const enriched = {};
  for (const [key, assigned] of Object.entries(slotAssignments || {})) {
    if (!assigned || typeof assigned !== "object") continue;
    const matched =
      (assigned.uploadId && byId.get(assigned.uploadId)) ||
      (assigned.publicUrl && byUrl.get(assigned.publicUrl)) ||
      null;
    enriched[key] = {
      ...assigned,
      webUrl: matched?.webUrl || assigned.webUrl || undefined,
    };
  }
  state.slotAssignments = enriched;
  writeSiteMediaState(state);
  return state.slotAssignments;
}

export function deleteSiteMediaUpload(targetId) {
  const state = readSiteMediaState();
  const seed = readJsonManifestFile(MEDIA_SEED_FILE);
  const seedIds = new Set((seed?.uploadedPhotos ?? []).map((p) => p?.id).filter(Boolean));
  const target = state.uploadedPhotos.find((p) => p.id === targetId);
  if (target?.url) {
    const filePath = resolveLocalMediaFilePath(target.url);
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
  const webMeta = target ? getWebVariantMeta(target) : getWebVariantMeta(targetId);
  if (webMeta?.webPath && webMeta.webPath.startsWith(WEB_UPLOADS_DIR + path.sep) && fs.existsSync(webMeta.webPath)) {
    try {
      fs.unlinkSync(webMeta.webPath);
    } catch {
      // ignore unlink failures
    }
  }
  const deletedSeedIds = Array.isArray(state.deletedSeedIds) ? [...state.deletedSeedIds] : [];
  if (seedIds.has(targetId) && !deletedSeedIds.includes(targetId)) {
    deletedSeedIds.push(targetId);
  }
  state.deletedSeedIds = deletedSeedIds;
  state.uploadedPhotos = state.uploadedPhotos.filter((p) => p.id !== targetId);
  for (const [slotKey, assigned] of Object.entries(state.slotAssignments)) {
    if (assigned?.uploadId === targetId) {
      delete state.slotAssignments[slotKey];
    }
  }
  writeSiteMediaState(state);
  return state;
}
