import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { supabase } from "./supabase.js";
import {
  addReview,
  getAdminCollection,
  getBlogBySlug,
  getBlogs,
  getDestinationBySlug,
  getDestinations,
  getGalleries,
  getPackageBySlug,
  getPackages,
  getReviews,
} from "./repositories.js";
import {
  UPLOADS_DIR,
  deleteSiteMediaUpload,
  detectImageSignature,
  ensureAllWebpVariants,
  ensureMediaDirs,
  findExistingMediaHashes,
  getActiveSiteMediaState,
  getMediaDiagnostics,
  optimizePhotoWebp,
  readSiteMediaState,
  resolveLocalMediaFilePath,
  saveUploadedSitePhoto,
  scheduleBackgroundWebpOptimization,
  updateSiteMediaSlots,
  writeSiteMediaState,
} from "./siteMedia.js";
import {
  checkVpsHealth,
  clearVpsRuntimeConfig,
  deleteUploadFromVps,
  getVpsConfig,
  invalidateVpsManifestCache,
  isVpsConfigured,
  pushSlotsToVps,
  pushUploadToVps,
  saveVpsRuntimeConfig,
} from "./vpsMedia.js";
import { identifyAllSitePhotos, needsPhotoIdentification } from "./photoIdentifier.js";
import { removeDuplicatePhotos, scanDuplicateClusters } from "./photoDeduplicator.js";

const demoSessions = new Map();

function getToken(req) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice(7).trim();
}

function timingSafeMatch(provided, expected) {
  if (!expected) return false;
  const a = Buffer.from(String(provided || ""), "utf8");
  const b = Buffer.from(String(expected), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function requireVpsMediaToken(req, res, next) {
  const expectedToken = String(process.env.VPS_MEDIA_TOKEN || "").trim();
  if (!expectedToken) {
    return res.status(503).json({
      message: "VPS_MEDIA_TOKEN is not configured in the server environment.",
    });
  }
  const token = getToken(req);
  if (!token || !timingSafeMatch(token, expectedToken)) {
    return res.status(401).json({
      message: "Unauthorized: invalid or missing VPS_MEDIA_TOKEN",
    });
  }
  next();
}

function toLocalUploadUrlIfMatching(rawUrl) {
  if (typeof rawUrl !== "string") return rawUrl;
  const trimmed = rawUrl.trim();
  const extractRel = (pathname) => {
    if (!pathname.startsWith("/uploads/site-photos/")) return null;
    const rest = pathname.slice("/uploads/site-photos/".length);
    if (rest.startsWith("web/")) {
      return `/uploads/site-photos/web/${path.basename(rest.slice("web/".length))}`;
    }
    return `/uploads/site-photos/${path.basename(rest)}`;
  };
  const direct = extractRel(trimmed);
  if (direct) return direct;
  try {
    const parsed = new URL(trimmed);
    const fromParsed = extractRel(parsed.pathname);
    if (fromParsed) return fromParsed;
  } catch {
    // keep external URLs as-is
  }
  return trimmed;
}

const pendingUploadChunks = new Map();
const MAX_CHUNK_SESSIONS = 48;
const MAX_CHUNKS_PER_FILE = 120;
const CHUNK_SESSION_TTL_MS = 10 * 60 * 1000;

function sweepExpiredUploadChunks() {
  const cutoff = Date.now() - CHUNK_SESSION_TTL_MS;
  for (const [id, entry] of pendingUploadChunks.entries()) {
    if (entry.createdAt < cutoff) {
      pendingUploadChunks.delete(id);
    }
  }
}

function assembleChunkUpload(body) {
  sweepExpiredUploadChunks();

  const uploadId = String(body?.uploadId || "").trim();
  const chunkIndex = Number(body?.chunkIndex);
  const totalChunks = Number(body?.totalChunks);
  const chunk = body?.chunk;

  if (!/^[A-Za-z0-9_-]{8,80}$/.test(uploadId)) {
    return { errorStatus: 400, errorMessage: "Invalid uploadId" };
  }
  if (
    !Number.isInteger(totalChunks) ||
    totalChunks < 1 ||
    totalChunks > MAX_CHUNKS_PER_FILE ||
    !Number.isInteger(chunkIndex) ||
    chunkIndex < 0 ||
    chunkIndex >= totalChunks
  ) {
    return { errorStatus: 400, errorMessage: "Invalid chunk indices" };
  }
  if (typeof chunk !== "string" || chunk.length === 0 || chunk.length > 1_000_000) {
    return { errorStatus: 400, errorMessage: "Invalid or oversized chunk payload" };
  }

  let session = pendingUploadChunks.get(uploadId);
  if (!session) {
    if (pendingUploadChunks.size >= MAX_CHUNK_SESSIONS) {
      return { errorStatus: 429, errorMessage: "Too many concurrent chunked uploads" };
    }
    session = {
      chunks: new Array(totalChunks).fill(null),
      totalChunks,
      received: 0,
      meta: {},
      createdAt: Date.now(),
    };
    pendingUploadChunks.set(uploadId, session);
  }

  if (session.totalChunks !== totalChunks) {
    pendingUploadChunks.delete(uploadId);
    return { errorStatus: 400, errorMessage: "Mismatched chunk count for uploadId" };
  }

  if (session.chunks[chunkIndex] === null) {
    session.received++;
  }
  session.chunks[chunkIndex] = chunk;

  const metaFields = [
    "filename",
    "mimeType",
    "width",
    "height",
    "driveFileId",
    "googlePhotosUrl",
    "originalHash",
    "source",
    "identifiedTitle",
    "aiCategory",
    "aiLocation",
    "aiSummary",
    "matchedSlotKey",
  ];
  for (const field of metaFields) {
    if (body[field] !== undefined && body[field] !== null && body[field] !== "") {
      session.meta[field] = body[field];
    }
  }

  if (session.received < totalChunks) {
    return { complete: false, received: session.received, totalChunks };
  }

  const dataUrl = session.chunks.join("");
  pendingUploadChunks.delete(uploadId);

  const base64Part = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
  const buffer = Buffer.from(base64Part, "base64");
  if (!buffer.length) {
    return { errorStatus: 400, errorMessage: "Empty reassembled image payload" };
  }

  const detectedMime = detectImageSignature(buffer);
  if (!detectedMime) {
    return {
      errorStatus: 400,
      errorMessage: "Unsupported or invalid image data. Only JPG, PNG, WebP, GIF, and AVIF images are allowed.",
    };
  }

  return {
    complete: true,
    dataUrl,
    buffer,
    detectedMime,
    meta: session.meta,
  };
}

function isNetworkError(error) {
  const msg = String(error?.message ?? error ?? "");
  return (
    msg.includes("fetch failed") ||
    msg.includes("ENOTFOUND") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("ETIMEDOUT")
  );
}

async function requireAuth(req, res, next) {
  const token = getToken(req);
  if (!token) {
    return res.status(401).json({ message: "Authentication required" });
  }

  if (token.startsWith("demo_") && demoSessions.has(token)) {
    req.user = demoSessions.get(token);
    return next();
  }

  if (!supabase) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }

  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ message: "Invalid or expired token" });
    }
    req.user = data.user;
    next();
  } catch (err) {
    if (isNetworkError(err) && demoSessions.has(token)) {
      req.user = demoSessions.get(token);
      return next();
    }
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}

async function requireAdmin(req, res, next) {
  await requireAuth(req, res, async () => {
    const user = req.user;
    const role =
      user.role ??
      user.app_metadata?.role ??
      user.user_metadata?.role;
    if (role !== "Admin") {
      return res.status(403).json({ message: "Admin access required" });
    }
    next();
  });
}

const routes = [
  "/about",
  "/admin",
  "/admin/analytics",
  "/admin/banking",
  "/admin/blogs",
  "/admin/bookings",
  "/admin/destinations",
  "/admin/food",
  "/admin/gallery",
  "/admin/heritage",
  "/admin/notifications",
  "/admin/packages",
  "/admin/reports",
  "/admin/reviews",
  "/admin/schemes",
  "/admin/settings",
  "/admin/sports",
  "/admin/students",
  "/admin/temples",
  "/admin/training",
  "/admin/users",
  "/ai-planner",
  "/ai-planner/itinerary",
  "/ai-planner/preferences",
  "/ai-planner/processing",
  "/blogs",
  "/booking",
  "/bookings",
  "/contact",
  "/design-system",
  "/destinations",
  "/faq",
  "/notifications",
  "/packages",
  "/profile",
  "/reviews/new",
  "/search",
  "/wishlist",
];

function handleError(res, error) {
  console.error(error);
  res.status(500).json({
    message: "Database request failed",
    detail: error.message,
  });
}

function issueDemoSession(email) {
  const role = email.toLowerCase().includes("tourist") ? "Tourist" : "Admin";
  const user = {
    id: "demo-user-1",
    email,
    role,
  };
  const accessToken = `demo_${Buffer.from(`${email}:${role}`).toString("base64url")}`;
  demoSessions.set(accessToken, user);
  return {
    user,
    access_token: accessToken,
    refresh_token: accessToken,
  };
}

export function registerApiRoutes(app) {
  // Reconcile disk uploads with site-media.json immediately on server startup
  const initialMedia = readSiteMediaState();
  console.log(
    `[AI Studio] Media library ready: ${initialMedia.uploadedPhotos.length} unique photo(s) indexed.`
  );
  scheduleBackgroundWebpOptimization(1500);

  app.post("/api/auth/login", async (req, res) => {
    try {
      const { email, password } = req.body ?? {};
      if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
      }

      if (!supabase) {
        return res.json(issueDemoSession(email));
      }

      try {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          if (isNetworkError(error)) {
            return res.json(issueDemoSession(email));
          }
          return res.status(401).json({ message: "Invalid credentials" });
        }
        const user = data.user;
        const role =
          user.app_metadata?.role ??
          user.user_metadata?.role ??
          null;
        return res.json({
          user: {
            id: user.id,
            email: user.email,
            role,
          },
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        });
      } catch (err) {
        if (isNetworkError(err)) {
          return res.json(issueDemoSession(email));
        }
        throw err;
      }
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/auth/me", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const role =
        user.role ??
        user.app_metadata?.role ??
        user.user_metadata?.role ??
        null;
      res.json({
        user: {
          id: user.id,
          email: user.email,
          role,
        },
      });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/auth/logout", async (req, res) => {
    const token = getToken(req);
    if (token) {
      demoSessions.delete(token);
    }
    if (!supabase) {
      return res.json({ ok: true });
    }
    try {
      await supabase.auth.signOut();
    } catch {
      // ignore offline signout failures
    }
    res.json({ ok: true });
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "paryatanbharati-backend",
      mode: supabase ? "supabase-with-fallback" : "in-memory-mock",
    });
  });

  app.get("/api/routes", (_req, res) => {
    res.json({
      count: routes.length,
      routes: routes.map((p) => ({
        path: p,
        api: `/api/pages${p === "/" ? "/home" : p}`,
        status: "ready",
      })),
    });
  });

  app.get("/api/packages", async (_req, res) => {
    try {
      res.json(await getPackages());
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/packages/:slug", async (req, res) => {
    try {
      const item = await getPackageBySlug(req.params.slug);
      if (!item) return res.status(404).json({ message: "Package not found" });
      res.json(item);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/destinations", async (_req, res) => {
    try {
      res.json(await getDestinations());
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/destinations/:slug", async (req, res) => {
    try {
      const item = await getDestinationBySlug(req.params.slug);
      if (!item) return res.status(404).json({ message: "Destination not found" });
      res.json(item);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/blogs", async (_req, res) => {
    try {
      res.json(await getBlogs());
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/blogs/:slug", async (req, res) => {
    try {
      const item = await getBlogBySlug(req.params.slug);
      if (!item) return res.status(404).json({ message: "Blog not found" });
      res.json(item);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/galleries", async (_req, res) => {
    try {
      res.json(await getGalleries());
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/reviews", async (_req, res) => {
    try {
      res.json(await getReviews());
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/reviews", (req, res) => {
    try {
      const { author, city, target, rating, excerpt, photos } = req.body ?? {};
      if (!excerpt || !String(excerpt).trim()) {
        return res.status(400).json({ message: "Review text is required" });
      }
      const created = addReview({ author, city, target, rating, excerpt, photos });
      res.status(201).json(created);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/admin/:collection", requireAdmin, async (req, res) => {
    try {
      const collection = await getAdminCollection(req.params.collection);
      if (!collection) return res.status(404).json({ message: "Collection not found" });
      res.json(collection);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/site-media", async (_req, res) => {
    try {
      const state = await getActiveSiteMediaState();
      const needsIdentificationCount = (state.uploadedPhotos || []).filter(
        needsPhotoIdentification
      ).length;
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ...state,
        needsIdentificationCount,
        diagnostics: getMediaDiagnostics(state),
      });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/site-media/diagnostics", async (_req, res) => {
    try {
      const state = await getActiveSiteMediaState({ bypassCache: true });
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ...getMediaDiagnostics(state),
        storageMode: state.storageMode || "local-fallback",
        vpsHost: state.vpsHost ?? null,
      });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/site-media/optimize-webp", async (req, res) => {
    try {
      const force = Boolean(req.body?.force);
      const result = await ensureAllWebpVariants({ force, maxConcurrency: 2 });
      const activeState = await getActiveSiteMediaState({ bypassCache: true });
      const needsIdentificationCount = (activeState.uploadedPhotos || []).filter(
        needsPhotoIdentification
      ).length;
      res.json({
        totalCandidates: result.totalCandidates,
        generatedCount: result.generatedCount,
        skippedCount: result.skippedCount,
        failedCount: result.failedCount,
        savedBytes: result.savedBytes,
        completedAt: result.completedAt,
        diagnostics: getMediaDiagnostics(activeState),
        state: {
          ...activeState,
          needsIdentificationCount,
        },
      });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/site-media/check-existing", async (req, res) => {
    try {
      const hashes = Array.isArray(req.body?.hashes) ? req.body.hashes.slice(0, 500) : [];
      if (isVpsConfigured()) {
        try {
          const state = await getActiveSiteMediaState({ bypassCache: true });
          const known = new Set();
          for (const p of state.uploadedPhotos || []) {
            if (p?.contentHash) known.add(String(p.contentHash).toLowerCase());
            if (p?.originalHash) known.add(String(p.originalHash).toLowerCase());
          }
          const matched = hashes
            .map((h) => String(h || "").trim().toLowerCase())
            .filter((h) => /^[a-f0-9]{32}$/.test(h) && known.has(h));
          return res.json({
            existingHashes: Array.from(new Set(matched)),
            activePhotoCount: (state.uploadedPhotos || []).length,
          });
        } catch {
          // Fall through to local check
        }
      }
      res.json(findExistingMediaHashes(hashes));
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/site-media/vps-status", async (_req, res) => {
    try {
      res.json(await checkVpsHealth());
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/site-media/vps-config", async (req, res) => {
    try {
      const { vpsMediaUrl, vpsMediaToken } = req.body ?? {};
      const health = await saveVpsRuntimeConfig({ vpsMediaUrl, vpsMediaToken });
      const state = await getActiveSiteMediaState({ bypassCache: true });
      const needsIdentificationCount = (state.uploadedPhotos || []).filter(
        needsPhotoIdentification
      ).length;
      res.json({
        health,
        state: {
          ...state,
          needsIdentificationCount,
        },
      });
    } catch (error) {
      res.status(400).json({
        message: error?.message || "Could not connect to VPS receiver.",
      });
    }
  });

  app.delete("/api/site-media/vps-config", async (_req, res) => {
    try {
      clearVpsRuntimeConfig();
      const state = await getActiveSiteMediaState({ bypassCache: true });
      const needsIdentificationCount = (state.uploadedPhotos || []).filter(
        needsPhotoIdentification
      ).length;
      res.json({
        ok: true,
        state: {
          ...state,
          needsIdentificationCount,
        },
      });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/site-media/identify-photos", async (req, res) => {
    try {
      const force = Boolean(req.body?.force);
      const limit = Math.max(1, Math.min(200, Number(req.body?.limit) || 32));
      const offset = Math.max(0, Number(req.body?.offset) || 0);
      const result = await identifyAllSitePhotos({ force, limit, offset });
      invalidateVpsManifestCache();
      const needsIdentificationCount = (result.uploadedPhotos || []).filter(
        needsPhotoIdentification
      ).length;
      res.json({
        ...result,
        needsIdentificationCount,
      });
    } catch (error) {
      res.status(502).json({
        message: error?.message || "Failed to identify photos with Gemini vision.",
      });
    }
  });

  app.post("/api/site-media/duplicates/scan", async (req, res) => {
    try {
      const maxPerScene = Number(req.body?.maxPerScene) || 2;
      const result = await scanDuplicateClusters({ maxPerScene });
      res.json(result);
    } catch (error) {
      res.status(502).json({
        message: error?.message || "Failed to scan photo library for duplicates.",
      });
    }
  });

  app.post("/api/site-media/duplicates/remove", async (req, res) => {
    try {
      const { removeIds, slotTransfers } = req.body ?? {};
      if (!Array.isArray(removeIds) || removeIds.length === 0) {
        return res.status(400).json({ message: "removeIds array is required" });
      }
      const result = await removeDuplicatePhotos({ removeIds, slotTransfers });
      const cfg = getVpsConfig();
      const needsIdentificationCount = (result.state?.uploadedPhotos || []).filter(
        needsPhotoIdentification
      ).length;
      res.json({
        ...result,
        state: {
          ...result.state,
          vpsHost: cfg.vpsHost ?? null,
          vpsError: null,
          needsIdentificationCount,
        },
      });
    } catch (error) {
      res.status(502).json({
        message: error?.message || "Failed to remove duplicate photos.",
      });
    }
  });

  app.post("/api/site-media/upload", async (req, res) => {
    try {
      const {
        filename = "photo.jpg",
        mimeType = "image/jpeg",
        dataUrl,
        width = 0,
        height = 0,
        driveFileId,
        googlePhotosUrl,
        originalHash,
        source = "upload",
      } = req.body ?? {};

      if (typeof dataUrl !== "string" || !dataUrl.length) {
        return res.status(400).json({ message: "Image dataUrl is required" });
      }

      const base64Part = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
      const buffer = Buffer.from(base64Part, "base64");
      if (!buffer.length) {
        return res.status(400).json({ message: "Empty image payload" });
      }

      const detectedMime = detectImageSignature(buffer);
      if (!detectedMime) {
        return res.status(400).json({
          message: "Unsupported or invalid image data. Only JPG, PNG, WebP, GIF, and AVIF images are allowed.",
        });
      }

      if (isVpsConfigured()) {
        try {
          const { photo, deduplicated } = await pushUploadToVps({
            filename,
            mimeType: detectedMime || mimeType,
            dataUrl,
            width,
            height,
            driveFileId,
            googlePhotosUrl,
            originalHash,
            source,
          });
          return res.status(deduplicated ? 200 : 201).json(photo);
        } catch (vpsErr) {
          return res.status(502).json({
            message: vpsErr?.message || "Failed to push uploaded photo to VPS media storage.",
          });
        }
      }

      const { photo, deduplicated } = saveUploadedSitePhoto({
        filename,
        mimeType: detectedMime || mimeType,
        buffer,
        width,
        height,
        driveFileId,
        googlePhotosUrl,
        originalHash,
        source,
      });

      const opt = await optimizePhotoWebp(photo, { inputBuffer: buffer }).catch(() => null);
      res.status(deduplicated ? 200 : 201).json(opt?.photo || photo);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/site-media/upload-chunk", async (req, res) => {
    try {
      const assembled = assembleChunkUpload(req.body ?? {});
      if (assembled.errorStatus) {
        return res.status(assembled.errorStatus).json({ message: assembled.errorMessage });
      }
      if (!assembled.complete) {
        return res.status(202).json({
          partial: true,
          received: assembled.received,
          totalChunks: assembled.totalChunks,
        });
      }

      const {
        filename = "photo.jpg",
        mimeType = "image/jpeg",
        width = 0,
        height = 0,
        driveFileId,
        googlePhotosUrl,
        originalHash,
        source = "upload",
      } = assembled.meta;

      if (isVpsConfigured()) {
        try {
          const { photo, deduplicated } = await pushUploadToVps({
            filename,
            mimeType: assembled.detectedMime || mimeType,
            dataUrl: assembled.dataUrl,
            width,
            height,
            driveFileId,
            googlePhotosUrl,
            originalHash,
            source,
          });
          return res.status(deduplicated ? 200 : 201).json(photo);
        } catch (vpsErr) {
          return res.status(502).json({
            message: vpsErr?.message || "Failed to push uploaded photo to VPS media storage.",
          });
        }
      }

      const { photo, deduplicated } = saveUploadedSitePhoto({
        filename,
        mimeType: assembled.detectedMime || mimeType,
        buffer: assembled.buffer,
        width,
        height,
        driveFileId,
        googlePhotosUrl,
        originalHash,
        source,
      });

      const opt = await optimizePhotoWebp(photo, { inputBuffer: assembled.buffer }).catch(() => null);
      res.status(deduplicated ? 200 : 201).json(opt?.photo || photo);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.put("/api/site-media/slots", async (req, res) => {
    try {
      const { slotAssignments } = req.body ?? {};
      if (!slotAssignments || typeof slotAssignments !== "object" || Array.isArray(slotAssignments)) {
        return res.status(400).json({ message: "slotAssignments object is required" });
      }

      if (isVpsConfigured()) {
        try {
          const updated = await pushSlotsToVps(slotAssignments);
          return res.json({ slotAssignments: updated });
        } catch (vpsErr) {
          return res.status(502).json({
            message: vpsErr?.message || "Failed to save website slot mappings on VPS.",
          });
        }
      }

      const updated = updateSiteMediaSlots(slotAssignments);
      res.json({ slotAssignments: updated });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.delete("/api/site-media/uploads/:id", async (req, res) => {
    try {
      if (isVpsConfigured()) {
        try {
          const state = await deleteUploadFromVps(req.params.id);
          return res.json({
            ...state,
            storageMode: "vps-connected",
          });
        } catch (vpsErr) {
          return res.status(502).json({
            message: vpsErr?.message || "Failed to delete photo from VPS storage.",
          });
        }
      }
      const state = deleteSiteMediaUpload(req.params.id);
      res.json(state);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/api/site-media/sync-vps", async (_req, res) => {
    try {
      if (!isVpsConfigured()) {
        return res.status(400).json({
          message: "Connect your Hostinger VPS URL & token first in Real Photo Studio.",
        });
      }

      const localState = readSiteMediaState();
      const localUrlToVpsUrl = new Map();
      let synced = 0;

      for (const localPhoto of localState.uploadedPhotos) {
        if (!localPhoto?.url?.startsWith("/uploads/site-photos/")) continue;
        const fname = path.basename(localPhoto.url);
        const fullPath = resolveLocalMediaFilePath(localPhoto.url);
        if (!fullPath || !fs.existsSync(fullPath)) continue;

        const buffer = fs.readFileSync(fullPath);
        const mime = detectImageSignature(buffer) || localPhoto.mimeType || "image/jpeg";
        const dataUrl = `data:${mime};base64,${buffer.toString("base64")}`;

        const { photo: vpsPhoto } = await pushUploadToVps({
          filename: localPhoto.name || fname,
          mimeType: mime,
          dataUrl,
          width: localPhoto.width || 0,
          height: localPhoto.height || 0,
          driveFileId: localPhoto.driveFileId,
          googlePhotosUrl: localPhoto.googlePhotosUrl,
          source: localPhoto.source || "upload",
          identifiedTitle: localPhoto.identifiedTitle,
          aiCategory: localPhoto.aiCategory,
          aiLocation: localPhoto.aiLocation,
          aiSummary: localPhoto.aiSummary,
          matchedSlotKey: localPhoto.matchedSlotKey,
        });

        if (vpsPhoto?.url) {
          localUrlToVpsUrl.set(localPhoto.url, vpsPhoto.url);
          synced++;
        }
      }

      const vpsState = await getActiveSiteMediaState({ bypassCache: true });
      const mergedSlots = { ...(vpsState.slotAssignments || {}) };
      let slotsChanged = false;
      for (const [key, assigned] of Object.entries(localState.slotAssignments || {})) {
        if (!assigned) continue;
        if (!mergedSlots[key]) {
          const upgradedUrl = assigned.publicUrl
            ? localUrlToVpsUrl.get(assigned.publicUrl) || assigned.publicUrl
            : undefined;
          if (upgradedUrl && !upgradedUrl.startsWith("/uploads/site-photos/")) {
            mergedSlots[key] = { ...assigned, publicUrl: upgradedUrl };
            slotsChanged = true;
          }
        }
      }

      if (slotsChanged) {
        await pushSlotsToVps(mergedSlots);
      }

      const finalState = await getActiveSiteMediaState({ bypassCache: true });
      const needsIdentificationCount = (finalState.uploadedPhotos || []).filter(
        needsPhotoIdentification
      ).length;
      res.json({
        synced,
        total: finalState.uploadedPhotos.length,
        state: {
          ...finalState,
          needsIdentificationCount,
        },
      });
    } catch (error) {
      res.status(502).json({
        message: error?.message || "Failed to sync local photos to VPS.",
      });
    }
  });

  app.post("/api/site-media/import-google-photos", async (req, res) => {
    try {
      const rawUrl = String(req.body?.url ?? "").trim();
      if (!rawUrl) {
        return res.status(400).json({ message: "Please paste a Google Photos share link." });
      }

      let parsedUrl;
      try {
        parsedUrl = new URL(rawUrl);
      } catch {
        return res.status(400).json({ message: "Please enter a valid URL starting with https://." });
      }

      if (parsedUrl.protocol !== "https:") {
        return res.status(400).json({ message: "Only https:// Google Photos links are supported." });
      }

      const host = parsedUrl.hostname.toLowerCase();
      if (host === "photos.google.com" && !parsedUrl.pathname.startsWith("/share/")) {
        return res.status(400).json({
          message:
            "That is your private Google Photos browser URL (photos.google.com/u/...). In Google Photos, select your photos or album, click Share → Create link (photos.app.goo.gl/...), and paste that link here.",
        });
      }

      if (host !== "photos.app.goo.gl" && host !== "photos.google.com") {
        return res.status(400).json({
          message:
            "Please paste a Google Photos shared link (https://photos.app.goo.gl/... or https://photos.google.com/share/...).",
        });
      }

      const pageRes = await fetch(parsedUrl.toString(), {
        redirect: "follow",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml",
        },
      });

      if (!pageRes.ok) {
        return res.status(400).json({
          message: `Could not open that Google Photos link (status ${pageRes.status}). Make sure link sharing is enabled.`,
        });
      }

      const html = await pageRes.text();
      const candidates = new Map();

      // Match AF_initDataCallback photo tuples: ["https://lh3.googleusercontent.com/pw/...", width, height]
      const tupleRegex =
        /\["(https:\/\/lh3\.googleusercontent\.com\/(?:pw\/)?[A-Za-z0-9_\-]+)"\s*,\s*(\d{3,5})\s*,\s*(\d{3,5})/g;
      for (const match of html.matchAll(tupleRegex)) {
        const baseUrl = match[1];
        const w = Number(match[2]) || 0;
        const h = Number(match[3]) || 0;
        if (baseUrl.includes("/a/") || w < 300 || h < 300) continue;
        if (!candidates.has(baseUrl) || (candidates.get(baseUrl).width * candidates.get(baseUrl).height) < w * h) {
          candidates.set(baseUrl, { baseUrl, width: w, height: h });
        }
      }

      // Fallback match for /pw/ image URLs if tuple dimensions weren't matched
      if (candidates.size === 0) {
        const pwRegex = /https:\/\/lh3\.googleusercontent\.com\/pw\/[A-Za-z0-9_\-]+/g;
        for (const match of html.matchAll(pwRegex)) {
          const baseUrl = match[0];
          if (!candidates.has(baseUrl)) {
            candidates.set(baseUrl, { baseUrl, width: 1920, height: 1080 });
          }
        }
      }

      if (candidates.size === 0) {
        return res.status(404).json({
          message:
            "No photos were found at that Google Photos link. Make sure it is a shared album/photo link (Share → Create link) and not a private account URL.",
        });
      }

      const state = await getActiveSiteMediaState({ bypassCache: true });
      const sortedCandidates = Array.from(candidates.values())
        .sort((a, b) => b.width * b.height - a.width * a.height)
        .slice(0, 200);

      const imported = [];
      if (!isVpsConfigured()) {
        ensureMediaDirs();
      }

      for (let i = 0; i < sortedCandidates.length; i++) {
        const item = sortedCandidates[i];
        const existing = state.uploadedPhotos.find(
          (p) => p.googlePhotosUrl === item.baseUrl
        );
        if (existing) {
          imported.push(existing);
          continue;
        }

        const downloadUrl = `${item.baseUrl}=s2400`;
        const imgRes = await fetch(downloadUrl, { redirect: "follow" });
        if (!imgRes.ok) continue;

        const contentType = imgRes.headers.get("content-type") || "image/jpeg";
        if (!contentType.startsWith("image/")) continue;

        const arrayBuf = await imgRes.arrayBuffer();
        const buffer = Buffer.from(arrayBuf);
        if (buffer.length < 5000) continue;

        const detectedMime = detectImageSignature(buffer) || contentType;
        if (isVpsConfigured()) {
          const dataUrl = `data:${detectedMime};base64,${buffer.toString("base64")}`;
          const { photo } = await pushUploadToVps({
            filename: `Google-Photo-${i + 1}.jpg`,
            mimeType: detectedMime,
            dataUrl,
            width: item.width || 1920,
            height: item.height || 1080,
            googlePhotosUrl: item.baseUrl,
            source: "google-photos",
          });
          imported.push(photo);
        } else {
          const { photo } = saveUploadedSitePhoto({
            filename: `Google-Photo-${i + 1}.jpg`,
            mimeType: detectedMime,
            buffer,
            width: item.width || 1920,
            height: item.height || 1080,
            googlePhotosUrl: item.baseUrl,
            source: "google-photos",
          });
          const opt = await optimizePhotoWebp(photo, { inputBuffer: buffer }).catch(() => null);
          imported.push(opt?.photo || photo);
        }
      }

      if (imported.length === 0) {
        return res.status(400).json({
          message:
            "Found photo entries in the album, but could not download the image files. Try downloading them from Google Photos and dropping them in the uploader.",
        });
      }

      res.status(201).json({ imported });
    } catch (error) {
      handleError(res, error);
    }
  });

  // Built-in /media-api/* receiver routes for Full-App VPS deployments (paryatanambharati.com)
  app.get("/media-api/health", (_req, res) => {
    try {
      const state = readSiteMediaState();
      const expectedToken = String(process.env.VPS_MEDIA_TOKEN || "").trim();
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        service: "paryatanam-fullapp-media",
        mediaCount: state.uploadedPhotos.length,
        storageDir: UPLOADS_DIR,
        tokenConfigured: Boolean(expectedToken),
      });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/media-api/manifest", (_req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      res.json(readSiteMediaState());
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/media-api/upload", requireVpsMediaToken, async (req, res) => {
    try {
      const {
        filename = "photo.jpg",
        mimeType = "image/jpeg",
        dataUrl,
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
      } = req.body ?? {};

      if (typeof dataUrl !== "string" || !dataUrl.length) {
        return res.status(400).json({ message: "Image dataUrl is required" });
      }

      const base64Part = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
      const buffer = Buffer.from(base64Part, "base64");
      if (!buffer.length) {
        return res.status(400).json({ message: "Empty image payload" });
      }

      const detectedMime = detectImageSignature(buffer);
      if (!detectedMime) {
        return res.status(400).json({
          message: "Only valid JPG, PNG, WebP, GIF, or AVIF images are accepted.",
        });
      }

      const { photo, deduplicated } = saveUploadedSitePhoto({
        filename,
        mimeType: detectedMime || mimeType,
        buffer,
        width,
        height,
        driveFileId,
        googlePhotosUrl,
        originalHash,
        source,
        identifiedTitle,
        aiCategory,
        aiLocation,
        aiSummary,
        matchedSlotKey,
      });

      const opt = await optimizePhotoWebp(photo, { inputBuffer: buffer }).catch(() => null);
      res.status(deduplicated ? 200 : 201).json({ photo: opt?.photo || photo, deduplicated });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post("/media-api/upload-chunk", requireVpsMediaToken, async (req, res) => {
    try {
      const assembled = assembleChunkUpload(req.body ?? {});
      if (assembled.errorStatus) {
        return res.status(assembled.errorStatus).json({ message: assembled.errorMessage });
      }
      if (!assembled.complete) {
        return res.status(202).json({
          partial: true,
          received: assembled.received,
          totalChunks: assembled.totalChunks,
        });
      }

      const {
        filename = "photo.jpg",
        mimeType = "image/jpeg",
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
      } = assembled.meta;

      const { photo, deduplicated } = saveUploadedSitePhoto({
        filename,
        mimeType: assembled.detectedMime || mimeType,
        buffer: assembled.buffer,
        width,
        height,
        driveFileId,
        googlePhotosUrl,
        originalHash,
        source,
        identifiedTitle,
        aiCategory,
        aiLocation,
        aiSummary,
        matchedSlotKey,
      });

      const opt = await optimizePhotoWebp(photo, { inputBuffer: assembled.buffer }).catch(() => null);
      res.status(deduplicated ? 200 : 201).json({ photo: opt?.photo || photo, deduplicated });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.put("/media-api/metadata", requireVpsMediaToken, (req, res) => {
    try {
      const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
      const state = readSiteMediaState();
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

      writeSiteMediaState(state);
      res.json({ updatedCount, uploadedPhotos: state.uploadedPhotos });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.put("/media-api/slots", requireVpsMediaToken, (req, res) => {
    try {
      const slotAssignments = req.body?.slotAssignments;
      if (!slotAssignments || typeof slotAssignments !== "object" || Array.isArray(slotAssignments)) {
        return res.status(400).json({ message: "slotAssignments object is required" });
      }

      const normalizedSlots = {};
      for (const [key, assigned] of Object.entries(slotAssignments)) {
        if (!assigned || typeof assigned !== "object") continue;
        normalizedSlots[key] = {
          ...assigned,
          publicUrl: assigned.publicUrl
            ? toLocalUploadUrlIfMatching(assigned.publicUrl)
            : assigned.publicUrl,
        };
      }

      const updated = updateSiteMediaSlots(normalizedSlots);
      res.json({ slotAssignments: updated });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.delete("/media-api/uploads/:id", requireVpsMediaToken, (req, res) => {
    try {
      const state = deleteSiteMediaUpload(req.params.id);
      res.json(state);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/pages/*path", (req, res) => {
    const pagePath = `/${(req.params.path ?? []).join("/")}`.replace(/\/+$/, "") || "/";
    res.json({
      path: pagePath,
      title:
        pagePath
          .split("/")
          .filter(Boolean)
          .map((part) => part.replace(/-/g, " "))
          .join(" / ") || "Home",
    });
  });
}
