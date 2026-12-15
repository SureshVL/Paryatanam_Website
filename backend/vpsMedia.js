import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VPS_CONFIG_FILE = path.join(__dirname, "data", "vps-config.json");
const BLOCKED_HOSTNAMES = new Set(["localhost", "localhost.localdomain", "0.0.0.0", "::1"]);

let manifestCache = null;
let manifestCacheExpiresAt = 0;

function isPrivateOrLoopbackHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith(".local")) return true;
  if (host.startsWith("127.") || host.startsWith("10.") || host.startsWith("169.254.")) return true;
  if (host.startsWith("192.168.")) return true;
  const match172 = host.match(/^172\.(\d{1,3})\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:")) return true;
  return false;
}

function readStoredVpsConfig() {
  try {
    if (!fs.existsSync(VPS_CONFIG_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(VPS_CONFIG_FILE, "utf8"));
    if (!raw || typeof raw !== "object") return null;
    return {
      vpsMediaUrl: String(raw.vpsMediaUrl || "").trim(),
      vpsMediaToken: String(raw.vpsMediaToken || "").trim(),
    };
  } catch {
    return null;
  }
}

export function validateVpsUrl(rawUrl) {
  const cleaned = String(rawUrl || "").trim();
  if (!cleaned) {
    return { valid: false, baseUrl: null, vpsHost: null, error: "VPS URL is required." };
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return {
        valid: false,
        baseUrl: null,
        vpsHost: null,
        error: "VPS URL must use https:// or http://.",
      };
    }
    if (process.env.ALLOW_PRIVATE_VPS_URL !== "true" && isPrivateOrLoopbackHost(parsed.hostname)) {
      return {
        valid: false,
        baseUrl: null,
        vpsHost: null,
        error: "VPS URL must point to a public domain or IP (e.g. https://paryatanambharati.com).",
      };
    }
    const baseUrl = `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, "")}`;
    return { valid: true, baseUrl, vpsHost: parsed.host, error: null };
  } catch {
    return { valid: false, baseUrl: null, vpsHost: null, error: "VPS URL is not a valid URL." };
  }
}

function getEffectiveCredentials() {
  const envUrl = String(process.env.VPS_MEDIA_URL || "").trim();
  const envToken = String(process.env.VPS_MEDIA_TOKEN || "").trim();
  const stored = readStoredVpsConfig();

  const rawUrl = envUrl || stored?.vpsMediaUrl || "";
  const token = envToken || stored?.vpsMediaToken || "";
  const source = envUrl ? "env" : stored?.vpsMediaUrl ? "admin-ui" : "none";
  return { rawUrl, token, source };
}

export function getVpsConfig() {
  const { rawUrl, token, source } = getEffectiveCredentials();
  if (!rawUrl) {
    return {
      configured: false,
      baseUrl: null,
      vpsHost: null,
      hasToken: Boolean(token),
      configSource: source,
      error: null,
    };
  }

  const checked = validateVpsUrl(rawUrl);
  if (!checked.valid) {
    return {
      configured: false,
      baseUrl: null,
      vpsHost: null,
      hasToken: Boolean(token),
      configSource: source,
      error: checked.error,
    };
  }

  return {
    configured: true,
    baseUrl: checked.baseUrl,
    vpsHost: checked.vpsHost,
    hasToken: Boolean(token),
    configSource: source,
    error: null,
  };
}

export async function saveVpsRuntimeConfig({ vpsMediaUrl, vpsMediaToken }) {
  const checked = validateVpsUrl(vpsMediaUrl);
  if (!checked.valid || !checked.baseUrl) {
    throw new Error(checked.error || "Invalid VPS URL.");
  }

  const existing = readStoredVpsConfig();
  const effectiveToken = String(vpsMediaToken || "").trim() || existing?.vpsMediaToken || "";
  if (!effectiveToken) {
    throw new Error("VPS upload token is required.");
  }

  // Test live VPS health before saving
  const healthRes = await fetch(`${checked.baseUrl}/media-api/health`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);

  if (!healthRes || !healthRes.ok) {
    throw new Error(
      `Could not reach ${checked.baseUrl}/media-api/health. Make sure vps-media-server/server.mjs is running and Nginx proxies /media-api/.`
    );
  }

  fs.mkdirSync(path.dirname(VPS_CONFIG_FILE), { recursive: true });
  const tmp = `${VPS_CONFIG_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(
    tmp,
    JSON.stringify(
      {
        vpsMediaUrl: checked.baseUrl,
        vpsMediaToken: effectiveToken,
        updatedAt: new Date().toISOString(),
      },
      null,
      2
    ),
    "utf8"
  );
  fs.renameSync(tmp, VPS_CONFIG_FILE);
  invalidateVpsManifestCache();
  return checkVpsHealth();
}

export function clearVpsRuntimeConfig() {
  if (fs.existsSync(VPS_CONFIG_FILE)) {
    fs.unlinkSync(VPS_CONFIG_FILE);
  }
  invalidateVpsManifestCache();
}

export function isVpsConfigured() {
  return getVpsConfig().configured;
}

export function invalidateVpsManifestCache() {
  manifestCache = null;
  manifestCacheExpiresAt = 0;
}

export function normalizeVpsPhotoUrl(url, baseUrl) {
  if (!url || !baseUrl) return url;
  const trimmed = String(url).trim();
  if (trimmed.startsWith("/uploads/site-photos/")) {
    return `${baseUrl}${trimmed}`;
  }
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return `${baseUrl}/uploads/site-photos/${path.basename(trimmed)}`;
}

function normalizeVpsManifest(raw, baseUrl) {
  const uploadedPhotos = Array.isArray(raw?.uploadedPhotos)
    ? raw.uploadedPhotos.map((p) => ({
        ...p,
        url: normalizeVpsPhotoUrl(p.url, baseUrl),
        webUrl: p.webUrl ? normalizeVpsPhotoUrl(p.webUrl, baseUrl) : p.webUrl,
      }))
    : [];

  const slotAssignments = {};
  if (raw?.slotAssignments && typeof raw.slotAssignments === "object") {
    for (const [key, assigned] of Object.entries(raw.slotAssignments)) {
      if (!assigned || typeof assigned !== "object") continue;
      slotAssignments[key] = {
        ...assigned,
        publicUrl: assigned.publicUrl
          ? normalizeVpsPhotoUrl(assigned.publicUrl, baseUrl)
          : assigned.publicUrl,
        webUrl: assigned.webUrl
          ? normalizeVpsPhotoUrl(assigned.webUrl, baseUrl)
          : assigned.webUrl,
      };
    }
  }

  return { uploadedPhotos, slotAssignments };
}

export async function fetchVpsManifest({ bypassCache = false } = {}) {
  const cfg = getVpsConfig();
  if (!cfg.configured || !cfg.baseUrl) {
    throw new Error(cfg.error || "VPS_MEDIA_URL is not configured.");
  }

  if (!bypassCache && manifestCache && Date.now() < manifestCacheExpiresAt) {
    return manifestCache;
  }

  const res = await fetch(`${cfg.baseUrl}/media-api/manifest`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`VPS manifest responded with ${res.status}${detail ? `: ${detail.slice(0, 120)}` : ""}`);
  }

  const raw = await res.json();
  const normalized = normalizeVpsManifest(raw, cfg.baseUrl);
  manifestCache = normalized;
  manifestCacheExpiresAt = Date.now() + 8000;
  return normalized;
}

export async function checkVpsHealth() {
  const cfg = getVpsConfig();
  if (!cfg.configured || !cfg.baseUrl) {
    return {
      configured: false,
      connected: false,
      storageMode: "local-fallback",
      vpsHost: cfg.vpsHost,
      hasToken: cfg.hasToken,
      configSource: cfg.configSource,
      mediaCount: 0,
      error: cfg.error,
    };
  }

  try {
    const res = await fetch(`${cfg.baseUrl}/media-api/health`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
    });

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        configured: true,
        connected: Boolean(data?.ok !== false),
        storageMode: "vps-connected",
        vpsHost: cfg.vpsHost,
        hasToken: cfg.hasToken,
        configSource: cfg.configSource,
        tokenConfiguredOnVps: Boolean(data?.tokenConfigured),
        mediaCount: Number(data?.mediaCount ?? 0),
        error: null,
      };
    }

    const manifest = await fetchVpsManifest({ bypassCache: true });
    return {
      configured: true,
      connected: true,
      storageMode: "vps-connected",
      vpsHost: cfg.vpsHost,
      hasToken: cfg.hasToken,
      configSource: cfg.configSource,
      mediaCount: manifest.uploadedPhotos.length,
      error: null,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      storageMode: "vps-error",
      vpsHost: cfg.vpsHost,
      hasToken: cfg.hasToken,
      configSource: cfg.configSource,
      mediaCount: 0,
      error: err?.message || "Could not reach VPS media receiver.",
    };
  }
}

export async function pushUploadToVps(payload) {
  const cfg = getVpsConfig();
  const { token } = getEffectiveCredentials();
  if (!cfg.configured || !cfg.baseUrl) {
    throw new Error(cfg.error || "VPS_MEDIA_URL is not configured.");
  }
  if (!token) {
    throw new Error("VPS_MEDIA_TOKEN is missing.");
  }

  const dataUrl = String(payload?.dataUrl || "");
  const CHUNK_THRESHOLD = 600_000;
  const CHUNK_SIZE = 450_000;

  if (dataUrl.length > CHUNK_THRESHOLD) {
    const uploadId = crypto.randomUUID();
    const totalChunks = Math.ceil(dataUrl.length / CHUNK_SIZE);
    const { dataUrl: _omitted, ...meta } = payload ?? {};
    let fallbackToSingle = false;

    for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
      const chunk = dataUrl.slice(chunkIndex * CHUNK_SIZE, (chunkIndex + 1) * CHUNK_SIZE);
      const chunkBody =
        chunkIndex === 0
          ? { ...meta, uploadId, chunkIndex, totalChunks, chunk }
          : { uploadId, chunkIndex, totalChunks, chunk };

      const res = await fetch(`${cfg.baseUrl}/media-api/upload-chunk`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(chunkBody),
        signal: AbortSignal.timeout(25000),
      });

      if (res.status === 404 && chunkIndex === 0) {
        fallbackToSingle = true;
        break;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || `VPS chunk upload failed (${res.status}).`);
      }

      if (chunkIndex === totalChunks - 1) {
        invalidateVpsManifestCache();
        const photo = data.photo
          ? {
              ...data.photo,
              url: normalizeVpsPhotoUrl(data.photo.url, cfg.baseUrl),
              webUrl: data.photo.webUrl
                ? normalizeVpsPhotoUrl(data.photo.webUrl, cfg.baseUrl)
                : data.photo.webUrl,
            }
          : normalizeVpsPhotoUrl(data?.url, cfg.baseUrl);
        return {
          photo,
          deduplicated: Boolean(data.deduplicated),
        };
      }
    }

    if (!fallbackToSingle) {
      throw new Error("VPS chunk upload did not complete.");
    }
  }

  const res = await fetch(`${cfg.baseUrl}/media-api/upload`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(25000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || `VPS upload failed (${res.status}).`);
  }

  invalidateVpsManifestCache();
  const photo = data.photo
    ? {
        ...data.photo,
        url: normalizeVpsPhotoUrl(data.photo.url, cfg.baseUrl),
        webUrl: data.photo.webUrl
          ? normalizeVpsPhotoUrl(data.photo.webUrl, cfg.baseUrl)
          : data.photo.webUrl,
      }
    : normalizeVpsPhotoUrl(data?.url, cfg.baseUrl);
  return {
    photo,
    deduplicated: Boolean(data.deduplicated),
  };
}

export async function pushMetadataToVps(updates) {
  const cfg = getVpsConfig();
  const { token } = getEffectiveCredentials();
  if (!cfg.configured || !cfg.baseUrl || !token) return null;

  const res = await fetch(`${cfg.baseUrl}/media-api/metadata`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ updates }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) return null;
  invalidateVpsManifestCache();
  return res.json().catch(() => null);
}

export async function pushSlotsToVps(slotAssignments) {
  const cfg = getVpsConfig();
  const { token } = getEffectiveCredentials();
  if (!cfg.configured || !cfg.baseUrl) {
    throw new Error(cfg.error || "VPS_MEDIA_URL is not configured.");
  }
  if (!token) {
    throw new Error("VPS_MEDIA_TOKEN is missing.");
  }

  const normalizedInput = {};
  for (const [key, assigned] of Object.entries(slotAssignments || {})) {
    if (!assigned || typeof assigned !== "object") continue;
    normalizedInput[key] = {
      ...assigned,
      publicUrl: assigned.publicUrl?.startsWith("/uploads/site-photos/")
        ? normalizeVpsPhotoUrl(assigned.publicUrl, cfg.baseUrl)
        : assigned.publicUrl,
      webUrl: assigned.webUrl?.startsWith("/uploads/site-photos/")
        ? normalizeVpsPhotoUrl(assigned.webUrl, cfg.baseUrl)
        : assigned.webUrl,
    };
  }

  const res = await fetch(`${cfg.baseUrl}/media-api/slots`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ slotAssignments: normalizedInput }),
    signal: AbortSignal.timeout(10000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || `VPS slot update failed (${res.status}).`);
  }

  invalidateVpsManifestCache();
  return normalizeVpsManifest({ slotAssignments: data.slotAssignments ?? normalizedInput }, cfg.baseUrl)
    .slotAssignments;
}

export async function deleteUploadFromVps(targetId) {
  const cfg = getVpsConfig();
  const { token } = getEffectiveCredentials();
  if (!cfg.configured || !cfg.baseUrl) {
    throw new Error(cfg.error || "VPS_MEDIA_URL is not configured.");
  }
  if (!token) {
    throw new Error("VPS_MEDIA_TOKEN is missing.");
  }

  const res = await fetch(`${cfg.baseUrl}/media-api/uploads/${encodeURIComponent(targetId)}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(10000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || `VPS delete failed (${res.status}).`);
  }

  invalidateVpsManifestCache();
  return normalizeVpsManifest(data, cfg.baseUrl);
}
