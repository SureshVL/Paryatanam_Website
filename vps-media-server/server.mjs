import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.VPS_MEDIA_PORT || 4100);
const HOST = process.env.VPS_MEDIA_HOST || "127.0.0.1";
const MEDIA_ROOT = path.resolve(process.env.VPS_MEDIA_DIR || "/var/www/paryatanam-media");
const PHOTOS_DIR = path.join(MEDIA_ROOT, "site-photos");
const WEB_DIR = path.join(PHOTOS_DIR, "web");
const MANIFEST_FILE = path.join(MEDIA_ROOT, "site-media.json");
const SEED_MANIFEST_FILE = path.resolve(
  process.env.VPS_SEED_MANIFEST_FILE || path.join(__dirname, "../backend/data/site-media.json")
);
const SEED_WEBP_DIR = path.resolve(
  process.env.VPS_SEED_WEBP_DIR || path.join(__dirname, "../backend/data/seed-webp")
);
const VPS_MEDIA_TOKEN = String(process.env.VPS_MEDIA_TOKEN || "").trim();
const PUBLIC_BASE_URL = String(process.env.VPS_PUBLIC_BASE_URL || "").replace(/\/+$/, "");

const MAX_BODY_BYTES = 38 * 1024 * 1024;
const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);
const MIME_BY_EXT = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
};

function ensureDirs() {
  fs.mkdirSync(PHOTOS_DIR, { recursive: true });
  fs.mkdirSync(WEB_DIR, { recursive: true });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}

function timingSafeMatch(provided, expected) {
  if (!expected) return false;
  const a = Buffer.from(String(provided || ""), "utf8");
  const b = Buffer.from(String(expected), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isAuthorized(req) {
  const header = String(req.headers.authorization || "");
  if (!header.startsWith("Bearer ")) return false;
  const token = header.slice(7).trim();
  return timingSafeMatch(token, VPS_MEDIA_TOKEN);
}

function sanitizeExtension(filename, mimeType) {
  const ext = path.extname(String(filename || "")).toLowerCase().replace(/[^a-z0-9.]/g, "");
  if (IMAGE_EXTENSIONS.has(ext)) return ext;
  if (mimeType === "image/png") return ".png";
  if (mimeType === "image/webp") return ".webp";
  if (mimeType === "image/gif") return ".gif";
  if (mimeType === "image/avif") return ".avif";
  return ".jpg";
}

function detectImageSignature(buf) {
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

function parseJpegDims(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  let w = 0;
  let h = 0;
  while (offset + 3 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset++;
      continue;
    }
    while (offset < buf.length && buf[offset] === 0xff) offset++;
    if (offset >= buf.length) break;
    const marker = buf[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > buf.length) break;
    const segLen = buf.readUInt16BE(offset);
    if (segLen < 2 || offset + segLen > buf.length) break;
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc &&
      segLen >= 7
    ) {
      h = buf.readUInt16BE(offset + 3);
      w = buf.readUInt16BE(offset + 5);
      break;
    }
    offset += segLen;
  }
  return w && h ? { width: w, height: h } : null;
}

function parsePngDims(buf) {
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  return null;
}

function getDimensions(buf, fallbackW = 0, fallbackH = 0) {
  const parsed = parseJpegDims(buf) || parsePngDims(buf);
  const width = parsed?.width || Number(fallbackW) || 0;
  const height = parsed?.height || Number(fallbackH) || 0;
  const pixels = width * height;
  const megapixels = pixels > 0 ? Number((pixels / 1_000_000).toFixed(1)) : 0;
  return {
    width,
    height,
    megapixels,
    resolutionTier: classifyResolution(width, height),
    orientation: classifyOrientation(width, height),
  };
}

function buildPublicUrl(filename, req, subdir = "") {
  const rel = subdir
    ? `/uploads/site-photos/${subdir}/${filename}`
    : `/uploads/site-photos/${filename}`;
  if (PUBLIC_BASE_URL) return `${PUBLIC_BASE_URL}${rel}`;
  const proto = String(req?.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
  const host = String(req?.headers["x-forwarded-host"] || req?.headers.host || "").split(",")[0].trim();
  return host ? `${proto}://${host}${rel}` : rel;
}

function getWebVariantStatus(id, fname, req) {
  const stem = id || path.basename(fname || "", path.extname(fname || ""));
  const safeBase = String(stem || "").replace(/[^A-Za-z0-9_-]/g, "");
  if (!safeBase) return null;
  const webName = `${safeBase}.webp`;
  const webPath = path.resolve(WEB_DIR, webName);
  if (!webPath.startsWith(WEB_DIR + path.sep) || !fs.existsSync(webPath)) return null;
  const stat = fs.statSync(webPath);
  if (!stat.isFile() || stat.size <= 0) return null;
  return {
    webUrl: buildPublicUrl(webName, req, "web"),
    webSizeBytes: stat.size,
    webPath,
  };
}

function readSeedCatalog() {
  try {
    if (!fs.existsSync(SEED_MANIFEST_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(SEED_MANIFEST_FILE, "utf8"));
    return {
      uploadedPhotos: Array.isArray(parsed.uploadedPhotos) ? parsed.uploadedPhotos : [],
      slotAssignments:
        parsed.slotAssignments && typeof parsed.slotAssignments === "object"
          ? parsed.slotAssignments
          : {},
    };
  } catch {
    return null;
  }
}

function getStemFromUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl) return "";
  const fname = rawUrl.split("?")[0].split("/").pop() || "";
  const dotIdx = fname.lastIndexOf(".");
  return dotIdx > 0 ? fname.slice(0, dotIdx) : fname;
}

function copySeedWebpIfPresent(rawId) {
  const safeBase = String(rawId || "").replace(/[^A-Za-z0-9_-]/g, "");
  if (!safeBase) return false;
  try {
    const webName = `${safeBase}.webp`;
    const dest = path.resolve(WEB_DIR, webName);
    if (!dest.startsWith(WEB_DIR + path.sep)) return false;
    if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return false;
    if (!fs.existsSync(SEED_WEBP_DIR)) return false;
    const src = path.resolve(SEED_WEBP_DIR, webName);
    if (!src.startsWith(SEED_WEBP_DIR + path.sep) || !fs.existsSync(src)) return false;
    const stat = fs.statSync(src);
    if (!stat.isFile() || stat.size <= 0) return false;
    ensureDirs();
    const tmp = `${dest}.seed.${process.pid}.${Date.now()}.tmp`;
    fs.copyFileSync(src, tmp);
    fs.renameSync(tmp, dest);
    return true;
  } catch {
    return false;
  }
}

function readRawManifest() {
  ensureDirs();
  try {
    if (!fs.existsSync(MANIFEST_FILE)) {
      return { uploadedPhotos: [], slotAssignments: {}, deletedSeedIds: [] };
    }
    const parsed = JSON.parse(fs.readFileSync(MANIFEST_FILE, "utf8"));
    return {
      uploadedPhotos: Array.isArray(parsed.uploadedPhotos) ? parsed.uploadedPhotos : [],
      slotAssignments:
        parsed.slotAssignments && typeof parsed.slotAssignments === "object"
          ? parsed.slotAssignments
          : {},
      deletedSeedIds: Array.isArray(parsed.deletedSeedIds)
        ? parsed.deletedSeedIds.map((id) => String(id || "").trim()).filter(Boolean)
        : [],
    };
  } catch {
    return { uploadedPhotos: [], slotAssignments: {}, deletedSeedIds: [] };
  }
}

function writeManifest(state) {
  ensureDirs();
  const payload = {
    uploadedPhotos: Array.isArray(state?.uploadedPhotos) ? state.uploadedPhotos : [],
    slotAssignments:
      state?.slotAssignments && typeof state.slotAssignments === "object"
        ? state.slotAssignments
        : {},
    deletedSeedIds: Array.isArray(state?.deletedSeedIds) ? state.deletedSeedIds : [],
  };
  const tmpFile = `${MANIFEST_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), "utf8");
  fs.renameSync(tmpFile, MANIFEST_FILE);
}

function reconcileManifest(req) {
  ensureDirs();
  const raw = readRawManifest();
  const seed = readSeedCatalog();
  const deletedSeedIds = Array.isArray(raw.deletedSeedIds) ? [...raw.deletedSeedIds] : [];
  const deletedSet = new Set(deletedSeedIds);

  const byFile = new Map();
  const byId = new Map();
  for (const photo of raw.uploadedPhotos) {
    if (photo?.id && !byId.has(photo.id)) byId.set(photo.id, photo);
    if (!photo?.url || photo.isWebpSeedOnly || photo.url.includes("/uploads/site-photos/web/")) continue;
    const fname = path.basename(photo.url.split("?")[0]);
    if (!byFile.has(fname)) byFile.set(fname, photo);
  }

  const diskFiles = fs
    .readdirSync(PHOTOS_DIR)
    .filter((f) => {
      if (f.startsWith(".") || !IMAGE_EXTENSIONS.has(path.extname(f).toLowerCase())) return false;
      try {
        return fs.statSync(path.join(PHOTOS_DIR, f)).isFile();
      } catch {
        return false;
      }
    });

  let changed = false;
  const seenHashes = new Map();
  const seenIds = new Set();
  const photos = [];

  for (const fname of diskFiles) {
    const fullPath = path.resolve(PHOTOS_DIR, fname);
    if (!fullPath.startsWith(PHOTOS_DIR + path.sep)) continue;
    const buffer = fs.readFileSync(fullPath);
    if (!buffer.length) continue;
    const contentHash = crypto.createHash("md5").update(buffer).digest("hex");
    const stem = path.basename(fname, path.extname(fname));
    const existing = byFile.get(fname) || byId.get(stem) || null;

    copySeedWebpIfPresent(existing?.id || stem);
    const webStatus = getWebVariantStatus(existing?.id, fname, req);

    if (existing) {
      if (!seenHashes.has(contentHash)) {
        const normalized = {
          ...existing,
          contentHash: existing.isWebpSeedOnly ? contentHash : existing.contentHash || contentHash,
          isWebpSeedOnly: undefined,
          seedOriginalHash: undefined,
          seedOriginalBytes: undefined,
          sizeBytes: existing.isWebpSeedOnly ? buffer.length : existing.sizeBytes || buffer.length,
          url: buildPublicUrl(fname, req),
          webUrl: webStatus ? webStatus.webUrl : undefined,
          webSizeBytes: webStatus ? webStatus.webSizeBytes : undefined,
        };
        if (
          existing.isWebpSeedOnly ||
          normalized.url !== existing.url ||
          normalized.webUrl !== existing.webUrl ||
          normalized.webSizeBytes !== existing.webSizeBytes
        ) {
          changed = true;
        }
        seenHashes.set(contentHash, normalized);
        seenIds.add(normalized.id);
        photos.push(normalized);
      }
      continue;
    }

    const ext = path.extname(fname).toLowerCase() || ".jpg";
    const meta = getDimensions(buffer);
    const stat = fs.statSync(fullPath);
    const recordId = stem;
    copySeedWebpIfPresent(recordId);
    const recWebStatus = getWebVariantStatus(recordId, fname, req);
    const record = {
      id: recordId,
      contentHash,
      name: fname,
      mimeType: MIME_BY_EXT[ext] || "image/jpeg",
      sizeBytes: buffer.length,
      ...meta,
      url: buildPublicUrl(fname, req),
      webUrl: recWebStatus ? recWebStatus.webUrl : undefined,
      webSizeBytes: recWebStatus ? recWebStatus.webSizeBytes : undefined,
      source: "upload",
      createdTime: stat.mtime.toISOString(),
    };
    seenHashes.set(contentHash, record);
    seenIds.add(record.id);
    photos.push(record);
    changed = true;
  }

  for (const seedPhoto of seed?.uploadedPhotos ?? []) {
    if (!seedPhoto?.id || seenIds.has(seedPhoto.id) || deletedSet.has(seedPhoto.id)) continue;
    if (copySeedWebpIfPresent(seedPhoto.id)) changed = true;
    const webStatus = getWebVariantStatus(seedPhoto.id, "", req);
    if (!webStatus) continue;

    const existingWeb = byId.get(seedPhoto.id);
    let webHash =
      existingWeb?.isWebpSeedOnly &&
      existingWeb?.webSizeBytes === webStatus.webSizeBytes &&
      existingWeb?.contentHash
        ? existingWeb.contentHash
        : null;
    if (!webHash) {
      webHash = crypto.createHash("md5").update(fs.readFileSync(webStatus.webPath)).digest("hex");
    }

    const webRecord = {
      id: seedPhoto.id,
      contentHash: webHash,
      seedOriginalHash: seedPhoto.contentHash || existingWeb?.seedOriginalHash || undefined,
      seedOriginalBytes: seedPhoto.sizeBytes || existingWeb?.seedOriginalBytes || undefined,
      isWebpSeedOnly: true,
      name: seedPhoto.name || existingWeb?.name,
      identifiedTitle: existingWeb?.identifiedTitle || seedPhoto.identifiedTitle || undefined,
      aiCategory: existingWeb?.aiCategory || seedPhoto.aiCategory || undefined,
      aiLocation: existingWeb?.aiLocation || seedPhoto.aiLocation || undefined,
      aiSummary: existingWeb?.aiSummary || seedPhoto.aiSummary || undefined,
      matchedSlotKey: existingWeb?.matchedSlotKey || seedPhoto.matchedSlotKey || undefined,
      mimeType: "image/webp",
      sizeBytes: webStatus.webSizeBytes,
      width: existingWeb?.width || seedPhoto.width || 0,
      height: existingWeb?.height || seedPhoto.height || 0,
      megapixels: existingWeb?.megapixels || seedPhoto.megapixels || 0,
      resolutionTier: existingWeb?.resolutionTier || seedPhoto.resolutionTier || "Standard",
      orientation: existingWeb?.orientation || seedPhoto.orientation || "landscape",
      url: webStatus.webUrl,
      webUrl: webStatus.webUrl,
      webSizeBytes: webStatus.webSizeBytes,
      source: existingWeb?.source || seedPhoto.source || "upload",
      createdTime: existingWeb?.createdTime || seedPhoto.createdTime || new Date().toISOString(),
    };
    if (
      !existingWeb ||
      !existingWeb.isWebpSeedOnly ||
      existingWeb.url !== webRecord.url ||
      existingWeb.webSizeBytes !== webRecord.webSizeBytes
    ) {
      changed = true;
    }
    seenIds.add(webRecord.id);
    photos.push(webRecord);
  }

  photos.sort((a, b) => {
    const pix = (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0);
    return pix !== 0 ? pix : (b.sizeBytes || 0) - (a.sizeBytes || 0);
  });

  if (photos.length !== raw.uploadedPhotos.length) changed = true;

  const photosById = new Map(photos.map((p) => [p.id, p]));
  const photosByStem = new Map(photos.map((p) => [getStemFromUrl(p.url), p]));
  const slotAssignments = { ...raw.slotAssignments };
  for (const [key, assigned] of Object.entries(slotAssignments)) {
    const pubUrl = assigned?.publicUrl;
    if (typeof pubUrl === "string" && pubUrl.includes("/uploads/site-photos/")) {
      const stem = getStemFromUrl(pubUrl);
      const matched =
        (assigned?.uploadId && photosById.get(assigned.uploadId)) ||
        (stem && photosByStem.get(stem)) ||
        null;
      if (!matched) {
        delete slotAssignments[key];
        changed = true;
      } else if (
        assigned.publicUrl !== matched.url ||
        assigned.webUrl !== (matched.webUrl || undefined) ||
        assigned.uploadId !== matched.id
      ) {
        slotAssignments[key] = {
          ...assigned,
          uploadId: matched.id,
          publicUrl: matched.url,
          webUrl: matched.webUrl || undefined,
        };
        changed = true;
      }
    }
  }

  if (seed?.slotAssignments) {
    for (const [key, seedSlot] of Object.entries(seed.slotAssignments)) {
      if (!seedSlot || slotAssignments[key]) continue;
      const stem = getStemFromUrl(seedSlot.publicUrl);
      const matched =
        (seedSlot.uploadId && photosById.get(seedSlot.uploadId)) ||
        (stem && photosByStem.get(stem)) ||
        null;
      if (matched) {
        slotAssignments[key] = {
          ...seedSlot,
          uploadId: matched.id,
          publicUrl: matched.url,
          webUrl: matched.webUrl || undefined,
        };
        changed = true;
      }
    }
  }

  const nextState = { uploadedPhotos: photos, slotAssignments, deletedSeedIds };
  if (changed || !fs.existsSync(MANIFEST_FILE)) {
    writeManifest(nextState);
  }
  return nextState;
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("Payload exceeds limit"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = parsedUrl.pathname;

    // Serve static images cleanly if Nginx passes /uploads/site-photos/ (including /web/*.webp) through
    if (req.method === "GET" && pathname.startsWith("/uploads/site-photos/")) {
      const rawName = decodeURIComponent(pathname.slice("/uploads/site-photos/".length));
      const isWebSubdir = rawName.startsWith("web/");
      const baseDir = isWebSubdir ? WEB_DIR : PHOTOS_DIR;
      const safeName = path.basename(isWebSubdir ? rawName.slice("web/".length) : rawName);
      const targetPath = path.resolve(baseDir, safeName);
      if (
        !safeName ||
        !targetPath.startsWith(baseDir + path.sep) ||
        !fs.existsSync(targetPath) ||
        !fs.statSync(targetPath).isFile()
      ) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(safeName).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME_BY_EXT[ext] || "application/octet-stream",
        "Cache-Control": "public, max-age=2592000, immutable",
        "Access-Control-Allow-Origin": "*",
      });
      fs.createReadStream(targetPath).pipe(res);
      return;
    }

    if (req.method === "GET" && pathname === "/media-api/health") {
      const state = reconcileManifest(req);
      sendJson(res, 200, {
        ok: true,
        service: "paryatanam-vps-media",
        mediaCount: state.uploadedPhotos.length,
        storageDir: PHOTOS_DIR,
        tokenConfigured: Boolean(VPS_MEDIA_TOKEN),
      });
      return;
    }

    if (req.method === "GET" && pathname === "/media-api/manifest") {
      sendJson(res, 200, reconcileManifest(req));
      return;
    }

    if (req.method === "POST" && pathname === "/media-api/upload") {
      if (!isAuthorized(req)) {
        sendJson(res, 401, { message: "Unauthorized: invalid or missing VPS_MEDIA_TOKEN" });
        return;
      }
      const body = await readJsonBody(req);
      const {
        filename = "photo.jpg",
        mimeType = "image/jpeg",
        dataUrl,
        width = 0,
        height = 0,
        driveFileId,
        googlePhotosUrl,
        source = "upload",
        identifiedTitle,
        aiCategory,
        aiLocation,
        aiSummary,
        matchedSlotKey,
      } = body;

      if (typeof dataUrl !== "string" || !dataUrl.length) {
        sendJson(res, 400, { message: "Image dataUrl is required" });
        return;
      }
      const base64Part = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
      const buffer = Buffer.from(base64Part, "base64");
      const detectedMime = detectImageSignature(buffer);
      if (!detectedMime) {
        sendJson(res, 400, { message: "Only valid JPG, PNG, WebP, GIF, or AVIF images are accepted." });
        return;
      }

      const state = reconcileManifest(req);
      if (driveFileId) {
        const hit = state.uploadedPhotos.find((p) => p.driveFileId === driveFileId);
        if (hit) {
          sendJson(res, 200, { photo: hit, deduplicated: true });
          return;
        }
      }
      if (googlePhotosUrl) {
        const hit = state.uploadedPhotos.find((p) => p.googlePhotosUrl === googlePhotosUrl);
        if (hit) {
          sendJson(res, 200, { photo: hit, deduplicated: true });
          return;
        }
      }

      const contentHash = crypto.createHash("md5").update(buffer).digest("hex");
      const existingByHash = state.uploadedPhotos.find((p) => p.contentHash === contentHash);
      if (existingByHash) {
        let dirty = false;
        if (driveFileId && !existingByHash.driveFileId) {
          existingByHash.driveFileId = driveFileId;
          dirty = true;
        }
        if (googlePhotosUrl && !existingByHash.googlePhotosUrl) {
          existingByHash.googlePhotosUrl = googlePhotosUrl;
          dirty = true;
        }
        if (identifiedTitle && existingByHash.identifiedTitle !== identifiedTitle) {
          existingByHash.identifiedTitle = identifiedTitle;
          if (filename) existingByHash.name = String(filename).slice(0, 180);
          dirty = true;
        }
        if (aiCategory && existingByHash.aiCategory !== aiCategory) {
          existingByHash.aiCategory = aiCategory;
          dirty = true;
        }
        if (aiLocation && existingByHash.aiLocation !== aiLocation) {
          existingByHash.aiLocation = aiLocation;
          dirty = true;
        }
        if (aiSummary && existingByHash.aiSummary !== aiSummary) {
          existingByHash.aiSummary = aiSummary;
          dirty = true;
        }
        if (matchedSlotKey && existingByHash.matchedSlotKey !== matchedSlotKey) {
          existingByHash.matchedSlotKey = matchedSlotKey;
          dirty = true;
        }
        if (dirty) writeManifest(state);
        sendJson(res, 200, { photo: existingByHash, deduplicated: true });
        return;
      }

      const id = crypto.randomUUID();
      const ext = sanitizeExtension(filename, detectedMime || mimeType);
      const diskFilename = `${id}${ext}`;
      const targetPath = path.resolve(PHOTOS_DIR, diskFilename);
      if (!targetPath.startsWith(PHOTOS_DIR + path.sep)) {
        sendJson(res, 400, { message: "Invalid filename" });
        return;
      }

      ensureDirs();
      fs.writeFileSync(targetPath, buffer);
      const dims = getDimensions(buffer, width, height);
      const photoRecord = {
        id,
        contentHash,
        driveFileId: driveFileId || undefined,
        googlePhotosUrl: googlePhotosUrl || undefined,
        name: String(filename).slice(0, 180),
        identifiedTitle: identifiedTitle || undefined,
        aiCategory: aiCategory || undefined,
        aiLocation: aiLocation || undefined,
        aiSummary: aiSummary || undefined,
        matchedSlotKey: matchedSlotKey || undefined,
        mimeType: detectedMime || String(mimeType),
        sizeBytes: buffer.length,
        ...dims,
        url: buildPublicUrl(diskFilename, req),
        source: String(source || "upload"),
        createdTime: new Date().toISOString(),
      };

      state.uploadedPhotos = [photoRecord, ...state.uploadedPhotos].sort((a, b) => {
        const pix = (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0);
        return pix !== 0 ? pix : (b.sizeBytes || 0) - (a.sizeBytes || 0);
      });
      writeManifest(state);
      sendJson(res, 201, { photo: photoRecord, deduplicated: false });
      return;
    }

    if (req.method === "PUT" && pathname === "/media-api/metadata") {
      if (!isAuthorized(req)) {
        sendJson(res, 401, { message: "Unauthorized" });
        return;
      }
      const body = await readJsonBody(req);
      const updates = Array.isArray(body?.updates) ? body.updates : [];
      const state = reconcileManifest(req);
      const byId = new Map(updates.map((u) => [u.id, u]));
      const byHash = new Map(updates.filter((u) => u.contentHash).map((u) => [u.contentHash, u]));

      let updatedCount = 0;
      state.uploadedPhotos = state.uploadedPhotos.map((p) => {
        const match = byId.get(p.id) || (p.contentHash ? byHash.get(p.contentHash) : null);
        if (!match) return p;
        updatedCount++;
        return {
          ...p,
          name: match.name ? String(match.name).slice(0, 180) : p.name,
          identifiedTitle: match.identifiedTitle ?? p.identifiedTitle,
          aiCategory: match.aiCategory ?? p.aiCategory,
          aiLocation: match.aiLocation ?? p.aiLocation,
          aiSummary: match.aiSummary ?? p.aiSummary,
          matchedSlotKey: match.matchedSlotKey ?? p.matchedSlotKey,
        };
      });
      writeManifest(state);
      sendJson(res, 200, { updatedCount, uploadedPhotos: state.uploadedPhotos });
      return;
    }

    if (req.method === "PUT" && pathname === "/media-api/slots") {
      if (!isAuthorized(req)) {
        sendJson(res, 401, { message: "Unauthorized" });
        return;
      }
      const body = await readJsonBody(req);
      const slotAssignments = body?.slotAssignments;
      if (!slotAssignments || typeof slotAssignments !== "object" || Array.isArray(slotAssignments)) {
        sendJson(res, 400, { message: "slotAssignments object is required" });
        return;
      }
      const state = reconcileManifest(req);
      state.slotAssignments = slotAssignments;
      writeManifest(state);
      sendJson(res, 200, { slotAssignments: state.slotAssignments });
      return;
    }

    if (req.method === "DELETE" && pathname.startsWith("/media-api/uploads/")) {
      if (!isAuthorized(req)) {
        sendJson(res, 401, { message: "Unauthorized" });
        return;
      }
      const targetId = decodeURIComponent(pathname.slice("/media-api/uploads/".length));
      const state = reconcileManifest(req);
      const target = state.uploadedPhotos.find((p) => p.id === targetId);
      if (target?.url) {
        const safeName = path.basename(target.url);
        const filePath = path.resolve(PHOTOS_DIR, safeName);
        if (filePath.startsWith(PHOTOS_DIR + path.sep) && fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
      const safeWebBase = String(target?.id || targetId || "").replace(/[^A-Za-z0-9_-]/g, "");
      if (safeWebBase) {
        const webPath = path.resolve(WEB_DIR, `${safeWebBase}.webp`);
        if (webPath.startsWith(WEB_DIR + path.sep) && fs.existsSync(webPath)) {
          fs.unlinkSync(webPath);
        }
      }
      const seed = readSeedCatalog();
      const seedIds = new Set((seed?.uploadedPhotos ?? []).map((p) => p?.id).filter(Boolean));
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
      writeManifest(state);
      sendJson(res, 200, state);
      return;
    }

    sendJson(res, 404, { message: "Not found" });
  } catch (err) {
    console.error("[VPS Media Error]", err);
    sendJson(res, 500, { message: err?.message || "Internal server error" });
  }
});

ensureDirs();
server.listen(PORT, HOST, () => {
  console.log(`[VPS Media Receiver] Listening on http://${HOST}:${PORT}, storing in ${PHOTOS_DIR}`);
});
