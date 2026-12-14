import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const PORT = Number(process.env.VPS_MEDIA_PORT || 4100);
const HOST = process.env.VPS_MEDIA_HOST || "127.0.0.1";
const MEDIA_ROOT = path.resolve(process.env.VPS_MEDIA_DIR || "/var/www/paryatanam-media");
const PHOTOS_DIR = path.join(MEDIA_ROOT, "site-photos");
const MANIFEST_FILE = path.join(MEDIA_ROOT, "site-media.json");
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

function buildPublicUrl(filename, req) {
  const rel = `/uploads/site-photos/${filename}`;
  if (PUBLIC_BASE_URL) return `${PUBLIC_BASE_URL}${rel}`;
  const proto = String(req?.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
  const host = String(req?.headers["x-forwarded-host"] || req?.headers.host || "").split(",")[0].trim();
  return host ? `${proto}://${host}${rel}` : rel;
}

function readRawManifest() {
  ensureDirs();
  try {
    if (!fs.existsSync(MANIFEST_FILE)) {
      return { uploadedPhotos: [], slotAssignments: {} };
    }
    const parsed = JSON.parse(fs.readFileSync(MANIFEST_FILE, "utf8"));
    return {
      uploadedPhotos: Array.isArray(parsed.uploadedPhotos) ? parsed.uploadedPhotos : [],
      slotAssignments:
        parsed.slotAssignments && typeof parsed.slotAssignments === "object"
          ? parsed.slotAssignments
          : {},
    };
  } catch {
    return { uploadedPhotos: [], slotAssignments: {} };
  }
}

function writeManifest(state) {
  ensureDirs();
  const tmpFile = `${MANIFEST_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), "utf8");
  fs.renameSync(tmpFile, MANIFEST_FILE);
}

function reconcileManifest(req) {
  ensureDirs();
  const raw = readRawManifest();
  const byFile = new Map();
  for (const photo of raw.uploadedPhotos) {
    if (!photo?.url) continue;
    const fname = path.basename(photo.url);
    if (!byFile.has(fname)) byFile.set(fname, photo);
  }

  const diskFiles = fs
    .readdirSync(PHOTOS_DIR)
    .filter((f) => !f.startsWith(".") && IMAGE_EXTENSIONS.has(path.extname(f).toLowerCase()));

  let changed = false;
  const seenHashes = new Map();
  const photos = [];

  for (const fname of diskFiles) {
    const fullPath = path.resolve(PHOTOS_DIR, fname);
    if (!fullPath.startsWith(PHOTOS_DIR + path.sep)) continue;
    const buffer = fs.readFileSync(fullPath);
    if (!buffer.length) continue;
    const contentHash = crypto.createHash("md5").update(buffer).digest("hex");
    const existing = byFile.get(fname);

    if (existing) {
      if (!seenHashes.has(contentHash)) {
        const normalized = {
          ...existing,
          contentHash: existing.contentHash || contentHash,
          url: buildPublicUrl(fname, req),
        };
        if (normalized.url !== existing.url) changed = true;
        seenHashes.set(contentHash, normalized);
        photos.push(normalized);
      }
      continue;
    }

    const ext = path.extname(fname).toLowerCase() || ".jpg";
    const meta = getDimensions(buffer);
    const stat = fs.statSync(fullPath);
    const record = {
      id: path.basename(fname, ext),
      contentHash,
      name: fname,
      mimeType: MIME_BY_EXT[ext] || "image/jpeg",
      sizeBytes: buffer.length,
      ...meta,
      url: buildPublicUrl(fname, req),
      source: "upload",
      createdTime: stat.mtime.toISOString(),
    };
    seenHashes.set(contentHash, record);
    photos.push(record);
    changed = true;
  }

  photos.sort((a, b) => {
    const pix = (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0);
    return pix !== 0 ? pix : (b.sizeBytes || 0) - (a.sizeBytes || 0);
  });

  if (photos.length !== raw.uploadedPhotos.length) changed = true;

  const liveFiles = new Set(diskFiles);
  const slotAssignments = { ...raw.slotAssignments };
  for (const [key, assigned] of Object.entries(slotAssignments)) {
    const pubUrl = assigned?.publicUrl;
    if (typeof pubUrl === "string" && pubUrl.includes("/uploads/site-photos/")) {
      const fname = path.basename(pubUrl);
      if (!liveFiles.has(fname)) {
        delete slotAssignments[key];
        changed = true;
      } else {
        const canonical = buildPublicUrl(fname, req);
        if (assigned.publicUrl !== canonical) {
          slotAssignments[key] = { ...assigned, publicUrl: canonical };
          changed = true;
        }
      }
    }
  }

  const nextState = { uploadedPhotos: photos, slotAssignments };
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

    // Serve static images cleanly if Nginx passes /uploads/site-photos/ through
    if (req.method === "GET" && pathname.startsWith("/uploads/site-photos/")) {
      const rawName = decodeURIComponent(pathname.slice("/uploads/site-photos/".length));
      const safeName = path.basename(rawName);
      const targetPath = path.resolve(PHOTOS_DIR, safeName);
      if (!safeName || !targetPath.startsWith(PHOTOS_DIR + path.sep) || !fs.existsSync(targetPath)) {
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
