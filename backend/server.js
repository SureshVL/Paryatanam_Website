import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { supabase } from "./supabase.js";
import {
  getAdminCollection,
  getBlogBySlug,
  getBlogs,
  getDestinationBySlug,
  getDestinations,
  getPackageBySlug,
  getPackages,
} from "./repositories.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const UPLOADS_DIR = path.join(__dirname, "uploads", "site-photos");
const MEDIA_STATE_FILE = path.join(DATA_DIR, "site-media.json");

function ensureMediaDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function readSiteMediaState() {
  ensureMediaDirs();
  try {
    if (!fs.existsSync(MEDIA_STATE_FILE)) {
      return { uploadedPhotos: [], slotAssignments: {} };
    }
    const raw = fs.readFileSync(MEDIA_STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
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

function writeSiteMediaState(state) {
  ensureMediaDirs();
  fs.writeFileSync(MEDIA_STATE_FILE, JSON.stringify(state, null, 2), "utf8");
}

function sanitizeExtension(filename, mimeType) {
  const extFromName = path.extname(filename || "").toLowerCase().replace(/[^a-z0-9.]/g, "");
  if ([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"].includes(extFromName)) {
    return extFromName;
  }
  if (mimeType === "image/png") return ".png";
  if (mimeType === "image/webp") return ".webp";
  if (mimeType === "image/gif") return ".gif";
  return ".jpg";
}

const demoSessions = new Map();

function getToken(req) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice(7);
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

  app.get("/api/admin/:collection", requireAdmin, async (req, res) => {
    try {
      const collection = await getAdminCollection(req.params.collection);
      if (!collection) return res.status(404).json({ message: "Collection not found" });
      res.json(collection);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get("/api/site-media", (_req, res) => {
    res.json(readSiteMediaState());
  });

  app.post("/api/site-media/upload", (req, res) => {
    try {
      const {
        filename = "photo.jpg",
        mimeType = "image/jpeg",
        dataUrl,
        width = 0,
        height = 0,
        driveFileId,
        source = "upload",
      } = req.body ?? {};

      if (typeof dataUrl !== "string" || !dataUrl.length) {
        return res.status(400).json({ message: "Image dataUrl is required" });
      }

      const state = readSiteMediaState();
      if (driveFileId) {
        const existing = state.uploadedPhotos.find((p) => p.driveFileId === driveFileId);
        if (existing) {
          return res.json(existing);
        }
      }

      const base64Part = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
      const buffer = Buffer.from(base64Part, "base64");
      if (!buffer.length) {
        return res.status(400).json({ message: "Empty image payload" });
      }

      const id = crypto.randomUUID();
      const ext = sanitizeExtension(filename, mimeType);
      const diskFilename = `${id}${ext}`;
      ensureMediaDirs();
      fs.writeFileSync(path.join(UPLOADS_DIR, diskFilename), buffer);

      const numWidth = Number(width) || 0;
      const numHeight = Number(height) || 0;
      const pixels = numWidth * numHeight;
      const megapixels = pixels > 0 ? Number((pixels / 1_000_000).toFixed(1)) : 0;
      const maxDim = Math.max(numWidth, numHeight);
      const minDim = Math.min(numWidth, numHeight);
      const resolutionTier =
        maxDim >= 3200 || minDim >= 2000
          ? "4K+"
          : maxDim >= 1800 || minDim >= 1000
          ? "Full HD"
          : maxDim >= 1200 || minDim >= 720
          ? "HD"
          : "Standard";

      const ratio = numWidth && numHeight ? numWidth / numHeight : 1.33;
      const orientation =
        ratio > 1.12 ? "landscape" : ratio < 0.88 ? "portrait" : "square";

      const photoRecord = {
        id,
        driveFileId: driveFileId || undefined,
        name: String(filename).slice(0, 180),
        mimeType: String(mimeType),
        sizeBytes: buffer.length,
        width: numWidth,
        height: numHeight,
        megapixels,
        resolutionTier,
        orientation,
        url: `/uploads/site-photos/${diskFilename}`,
        source,
        createdTime: new Date().toISOString(),
      };

      state.uploadedPhotos.unshift(photoRecord);
      state.uploadedPhotos.sort((a, b) => {
        const pixDiff = b.width * b.height - a.width * a.height;
        if (pixDiff !== 0) return pixDiff;
        return b.sizeBytes - a.sizeBytes;
      });

      writeSiteMediaState(state);
      res.status(201).json(photoRecord);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.put("/api/site-media/slots", (req, res) => {
    try {
      const { slotAssignments } = req.body ?? {};
      if (!slotAssignments || typeof slotAssignments !== "object" || Array.isArray(slotAssignments)) {
        return res.status(400).json({ message: "slotAssignments object is required" });
      }
      const state = readSiteMediaState();
      state.slotAssignments = slotAssignments;
      writeSiteMediaState(state);
      res.json({ slotAssignments: state.slotAssignments });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.delete("/api/site-media/uploads/:id", (req, res) => {
    try {
      const targetId = req.params.id;
      const state = readSiteMediaState();
      const target = state.uploadedPhotos.find((p) => p.id === targetId);
      if (target?.url) {
        const filename = path.basename(target.url);
        const filePath = path.join(UPLOADS_DIR, filename);
        if (fs.existsSync(filePath)) {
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
      res.json(state);
    } catch (error) {
      handleError(res, error);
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

      const state = readSiteMediaState();
      const sortedCandidates = Array.from(candidates.values())
        .sort((a, b) => b.width * b.height - a.width * a.height)
        .slice(0, 24);

      const imported = [];
      ensureMediaDirs();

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

        const id = crypto.randomUUID();
        const ext = sanitizeExtension("photo", contentType);
        const diskFilename = `${id}${ext}`;
        fs.writeFileSync(path.join(UPLOADS_DIR, diskFilename), buffer);

        const numWidth = item.width || 1920;
        const numHeight = item.height || 1080;
        const pixels = numWidth * numHeight;
        const megapixels = pixels > 0 ? Number((pixels / 1_000_000).toFixed(1)) : 0;
        const maxDim = Math.max(numWidth, numHeight);
        const minDim = Math.min(numWidth, numHeight);
        const resolutionTier =
          maxDim >= 3200 || minDim >= 2000
            ? "4K+"
            : maxDim >= 1800 || minDim >= 1000
            ? "Full HD"
            : maxDim >= 1200 || minDim >= 720
            ? "HD"
            : "Standard";

        const ratio = numWidth && numHeight ? numWidth / numHeight : 1.33;
        const orientation =
          ratio > 1.12 ? "landscape" : ratio < 0.88 ? "portrait" : "square";

        const record = {
          id,
          googlePhotosUrl: item.baseUrl,
          name: `Google-Photo-${i + 1}${ext}`,
          mimeType: contentType,
          sizeBytes: buffer.length,
          width: numWidth,
          height: numHeight,
          megapixels,
          resolutionTier,
          orientation,
          url: `/uploads/site-photos/${diskFilename}`,
          source: "google-photos",
          createdTime: new Date().toISOString(),
        };

        state.uploadedPhotos.unshift(record);
        imported.push(record);
      }

      if (imported.length === 0) {
        return res.status(400).json({
          message:
            "Found photo entries in the album, but could not download the image files. Try downloading them from Google Photos and dropping them in the uploader.",
        });
      }

      state.uploadedPhotos.sort((a, b) => {
        const pixDiff = b.width * b.height - a.width * a.height;
        if (pixDiff !== 0) return pixDiff;
        return b.sizeBytes - a.sizeBytes;
      });
      writeSiteMediaState(state);

      res.status(201).json({ imported });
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
