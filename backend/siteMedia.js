import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PHOTO_BLOGS, PHOTO_GALLERIES, PHOTO_TESTIMONIES } from "./photoStories.js";
import { fetchVpsManifest, getVpsConfig } from "./vpsMedia.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(__dirname, "data");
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
export const MEDIA_STATE_FILE = path.join(MEDIA_RUNTIME_DIR, "site-media.runtime.json");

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
      appliedSeedHash: seed?.hash ?? null,
      seedChanged: Boolean(seed),
    };
  }

  if (seed && seed.hash !== runtime.appliedSeedHash) {
    // Seed catalog was updated via git pull: merge updated curated metadata and slots cleanly
    const byUrl = new Map();
    for (const photo of runtime.uploadedPhotos) {
      if (photo?.url) byUrl.set(photo.url, photo);
    }
    for (const seedPhoto of seed.uploadedPhotos) {
      if (seedPhoto?.url) {
        const prev = byUrl.get(seedPhoto.url);
        byUrl.set(seedPhoto.url, prev ? { ...prev, ...seedPhoto } : seedPhoto);
      }
    }
    return {
      uploadedPhotos: Array.from(byUrl.values()),
      slotAssignments: { ...runtime.slotAssignments, ...seed.slotAssignments },
      appliedSeedHash: seed.hash,
      seedChanged: true,
    };
  }

  return {
    uploadedPhotos: runtime.uploadedPhotos,
    slotAssignments: runtime.slotAssignments,
    appliedSeedHash: runtime.appliedSeedHash ?? seed?.hash ?? null,
    seedChanged: false,
  };
}

export function writeSiteMediaState(state) {
  ensureMediaDirs();
  const existingRuntime = readJsonManifestFile(MEDIA_STATE_FILE);
  const seed = readJsonManifestFile(MEDIA_SEED_FILE);
  const payload = {
    uploadedPhotos: Array.isArray(state?.uploadedPhotos) ? state.uploadedPhotos : [],
    slotAssignments:
      state?.slotAssignments && typeof state.slotAssignments === "object"
        ? state.slotAssignments
        : {},
    appliedSeedHash: state?.appliedSeedHash ?? existingRuntime?.appliedSeedHash ?? seed?.hash ?? undefined,
  };
  const tmpFile = `${MEDIA_STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), "utf8");
  fs.renameSync(tmpFile, MEDIA_STATE_FILE);
}

function restoreSlotAssignmentsFromSeed(reconciledPhotos, slotAssignments, seed) {
  if (!seed?.slotAssignments || typeof seed.slotAssignments !== "object") return false;
  const byId = new Map();
  const byUrl = new Map();
  for (const photo of reconciledPhotos) {
    if (photo?.id) byId.set(photo.id, photo);
    if (photo?.url) byUrl.set(photo.url, photo);
  }

  let restored = false;
  for (const [slotKey, seedSlot] of Object.entries(seed.slotAssignments)) {
    if (!seedSlot || typeof seedSlot !== "object" || slotAssignments[slotKey]) continue;
    const matched =
      (seedSlot.uploadId && byId.get(seedSlot.uploadId)) ||
      (seedSlot.publicUrl && byUrl.get(seedSlot.publicUrl)) ||
      null;
    if (matched) {
      slotAssignments[slotKey] = {
        ...seedSlot,
        uploadId: matched.id,
        publicUrl: matched.url,
      };
      restored = true;
    }
  }
  return restored;
}

/**
 * Reconciles backend/uploads/site-photos against site-media.runtime.json (seeded from site-media.json):
 * - Never writes to Git-tracked site-media.json so VPS git pulls remain conflict-free
 * - Preserves and restores curated seed metadata & slotAssignments by filename or MD5 contentHash
 * - Recovers unindexed unique images sitting on disk with EXIF-corrected dimensions
 * - Deduplicates redundant identical files by MD5 hash without deleting protected/referenced URLs
 */
export function reconcileSiteMediaState() {
  ensureMediaDirs();
  const seed = readJsonManifestFile(MEDIA_SEED_FILE);
  const rawState = readRawMediaJson();
  const slotAssignments = { ...rawState.slotAssignments };
  const protectedUrls = new Set(PROTECTED_URLS);
  for (const assigned of Object.values(slotAssignments)) {
    if (assigned?.publicUrl) protectedUrls.add(assigned.publicUrl);
  }

  const existingByFilename = new Map();
  for (const photo of rawState.uploadedPhotos) {
    if (!photo?.url) continue;
    const fname = path.basename(photo.url);
    if (!existingByFilename.has(fname)) {
      existingByFilename.set(fname, photo);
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
      return {
        filename,
        fullPath,
        mtimeMs: stat.mtimeMs,
        mtimeIso: stat.mtime.toISOString(),
        isIndexed: existingByFilename.has(filename),
        isProtected: protectedUrls.has(`/uploads/site-photos/${filename}`),
      };
    })
    .sort((a, b) => {
      if (a.isIndexed !== b.isIndexed) return a.isIndexed ? -1 : 1;
      if (a.isProtected !== b.isProtected) return a.isProtected ? -1 : 1;
      return a.mtimeMs - b.mtimeMs;
    });

  let changed = false;
  const seenHashes = new Map();
  const reconciled = [];
  let recoveredCount = 0;

  for (const entry of diskEntries) {
    const buffer = fs.readFileSync(entry.fullPath);
    if (!buffer.length) continue;

    const contentHash = crypto.createHash("md5").update(buffer).digest("hex");
    const existing = existingByFilename.get(entry.filename);
    const seedMatch = seedByFilename.get(entry.filename) || seedByHash.get(contentHash) || null;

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
      const needsMeta =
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

      let updated = existing;
      if (needsMeta || needsSeedMeta) {
        const meta = needsMeta
          ? getImageMetadataFromBuffer(buffer, existing.width, existing.height)
          : null;
        updated = {
          ...existing,
          contentHash,
          sizeBytes: existing.sizeBytes || buffer.length,
          width: existing.width || meta?.width || 0,
          height: existing.height || meta?.height || 0,
          megapixels: existing.megapixels || meta?.megapixels || 0,
          resolutionTier: existing.resolutionTier || meta?.resolutionTier || "Standard",
          orientation: existing.orientation || meta?.orientation || "landscape",
          name:
            !existing.identifiedTitle && seedMatch?.name
              ? seedMatch.name
              : existing.name,
          identifiedTitle: existing.identifiedTitle || seedMatch?.identifiedTitle || undefined,
          aiCategory: existing.aiCategory || seedMatch?.aiCategory || undefined,
          aiLocation: existing.aiLocation || seedMatch?.aiLocation || undefined,
          aiSummary: existing.aiSummary || seedMatch?.aiSummary || undefined,
          matchedSlotKey: existing.matchedSlotKey || seedMatch?.matchedSlotKey || undefined,
        };
        changed = true;
      }

      if (!seenHashes.has(contentHash)) {
        seenHashes.set(contentHash, updated);
        reconciled.push(updated);
      } else if (entry.isProtected) {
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
    const ext = path.extname(entry.filename).toLowerCase() || ".jpg";
    const meta = getImageMetadataFromBuffer(buffer);
    const dateLabel = formatExifDateLabel(meta.dateTaken);
    const baseId = path.basename(entry.filename, ext);
    const cleanTitle =
      seedMatch?.name ||
      (dateLabel
        ? `India Travel Moment (${dateLabel}) #${String(recoveredCount).padStart(2, "0")}${ext}`
        : `India Travel Moment #${String(recoveredCount).padStart(2, "0")}${ext}`);

    const record = {
      id: seedMatch?.id && path.basename(seedMatch.url || "") === entry.filename ? seedMatch.id : baseId,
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
      url: `/uploads/site-photos/${entry.filename}`,
      source: seedMatch?.source || "upload",
      createdTime: seedMatch?.createdTime || entry.mtimeIso,
    };

    seenHashes.set(contentHash, record);
    reconciled.push(record);
    changed = true;
  }

  // Detect any indexed items whose backing file vanished
  if (reconciled.length !== rawState.uploadedPhotos.length) {
    changed = true;
  }

  // Prune stale slotAssignments referencing missing local /uploads/site-photos/ files
  const liveUploadUrls = new Set(reconciled.map((p) => p.url));
  for (const [slotKey, assigned] of Object.entries(slotAssignments)) {
    const pubUrl = assigned?.publicUrl;
    if (
      typeof pubUrl === "string" &&
      pubUrl.startsWith("/uploads/site-photos/") &&
      !liveUploadUrls.has(pubUrl)
    ) {
      delete slotAssignments[slotKey];
      changed = true;
    }
  }

  if (restoreSlotAssignmentsFromSeed(reconciled, slotAssignments, seed)) {
    changed = true;
  }

  const sorted = sortPhotosByResolution(reconciled);
  const nextState = {
    uploadedPhotos: sorted,
    slotAssignments,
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

  const seedMatch = seed?.uploadedPhotos?.find((p) => p.contentHash === contentHash) || null;
  const ext = sanitizeExtension(filename, mimeType);
  const seedBasename = seedMatch?.url ? path.basename(seedMatch.url) : "";
  const id = seedMatch?.id || crypto.randomUUID();
  const diskFilename = seedBasename && IMAGE_EXTENSIONS.has(path.extname(seedBasename).toLowerCase())
    ? seedBasename
    : `${id}${ext}`;

  ensureMediaDirs();
  const targetPath = path.resolve(UPLOADS_DIR, diskFilename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error("Invalid upload target path");
  }
  fs.writeFileSync(targetPath, buffer);

  const meta = getImageMetadataFromBuffer(buffer, width, height);
  const photoRecord = {
    id,
    contentHash,
    originalHash: cleanOriginalHash,
    driveFileId: driveFileId || undefined,
    googlePhotosUrl: googlePhotosUrl || undefined,
    name: String(
      identifiedTitle ? filename : seedMatch?.name || filename
    ).slice(0, 180),
    identifiedTitle: identifiedTitle || seedMatch?.identifiedTitle || undefined,
    aiCategory: aiCategory || seedMatch?.aiCategory || undefined,
    aiLocation: aiLocation || seedMatch?.aiLocation || undefined,
    aiSummary: aiSummary || seedMatch?.aiSummary || undefined,
    matchedSlotKey: matchedSlotKey || seedMatch?.matchedSlotKey || undefined,
    mimeType: String(mimeType),
    sizeBytes: buffer.length,
    width: meta.width,
    height: meta.height,
    megapixels: meta.megapixels,
    resolutionTier: meta.resolutionTier,
    orientation: meta.orientation,
    url: `/uploads/site-photos/${diskFilename}`,
    source,
    createdTime: seedMatch?.createdTime || new Date().toISOString(),
  };

  state.uploadedPhotos = sortPhotosByResolution([photoRecord, ...state.uploadedPhotos]);
  restoreSlotAssignmentsFromSeed(state.uploadedPhotos, state.slotAssignments, seed);
  writeSiteMediaState(state);
  return { photo: photoRecord, deduplicated: false };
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

  let diskFileCount = 0;
  try {
    diskFileCount = fs
      .readdirSync(UPLOADS_DIR)
      .filter((f) => !f.startsWith(".") && IMAGE_EXTENSIONS.has(path.extname(f).toLowerCase())).length;
  } catch {
    diskFileCount = 0;
  }

  const isProduction = process.env.NODE_ENV === "production";
  return {
    isProduction,
    runtimeMode: isProduction ? "production" : "development",
    storageKind: USING_EXTERNAL_STORAGE ? "external-persistent" : "project-local",
    uploadsWritable,
    seedCount: seed?.uploadedPhotos?.length ?? 0,
    activePhotoCount: Array.isArray(state?.uploadedPhotos) ? state.uploadedPhotos.length : 0,
    diskFileCount,
    samplePhotoUrl: state?.uploadedPhotos?.[0]?.url || null,
  };
}

export function updateSiteMediaSlots(slotAssignments) {
  const state = readSiteMediaState();
  state.slotAssignments = slotAssignments;
  writeSiteMediaState(state);
  return state.slotAssignments;
}

export function deleteSiteMediaUpload(targetId) {
  const state = readSiteMediaState();
  const target = state.uploadedPhotos.find((p) => p.id === targetId);
  if (target?.url) {
    const filename = path.basename(target.url);
    const filePath = path.resolve(UPLOADS_DIR, filename);
    if (filePath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
  state.uploadedPhotos = state.uploadedPhotos.filter((p) => p.id !== targetId);
  for (const [slotKey, assigned] of Object.entries(state.slotAssignments)) {
    if (assigned?.uploadId === targetId) {
      delete state.slotAssignments[slotKey];
    }
  }
  writeSiteMediaState(state);
  return state;
}
