import path from "node:path";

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

export function getVpsConfig() {
  const rawUrl = String(process.env.VPS_MEDIA_URL || "").trim();
  const token = String(process.env.VPS_MEDIA_TOKEN || "").trim();
  if (!rawUrl) {
    return { configured: false, baseUrl: null, vpsHost: null, hasToken: Boolean(token), error: null };
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return {
        configured: false,
        baseUrl: null,
        vpsHost: null,
        hasToken: Boolean(token),
        error: "VPS_MEDIA_URL must use https:// or http://.",
      };
    }
    if (process.env.ALLOW_PRIVATE_VPS_URL !== "true" && isPrivateOrLoopbackHost(parsed.hostname)) {
      return {
        configured: false,
        baseUrl: null,
        vpsHost: null,
        hasToken: Boolean(token),
        error: "VPS_MEDIA_URL must point to a public domain or IP (e.g. https://paryatanambharati.com).",
      };
    }
    const baseUrl = `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, "")}`;
    return {
      configured: true,
      baseUrl,
      vpsHost: parsed.host,
      hasToken: Boolean(token),
      error: null,
    };
  } catch {
    return {
      configured: false,
      baseUrl: null,
      vpsHost: null,
      hasToken: Boolean(token),
      error: "VPS_MEDIA_URL is not a valid URL.",
    };
  }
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
    // Re-host relative upload path onto configured baseUrl if needed
    return trimmed;
  }
  return `${baseUrl}/uploads/site-photos/${path.basename(trimmed)}`;
}

function normalizeVpsManifest(raw, baseUrl) {
  const uploadedPhotos = Array.isArray(raw?.uploadedPhotos)
    ? raw.uploadedPhotos.map((p) => ({
        ...p,
        url: normalizeVpsPhotoUrl(p.url, baseUrl),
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
      mediaCount: 0,
      error: err?.message || "Could not reach VPS media receiver.",
    };
  }
}

export async function pushUploadToVps(payload) {
  const cfg = getVpsConfig();
  const token = String(process.env.VPS_MEDIA_TOKEN || "").trim();
  if (!cfg.configured || !cfg.baseUrl) {
    throw new Error(cfg.error || "VPS_MEDIA_URL is not configured.");
  }
  if (!token) {
    throw new Error("VPS_MEDIA_TOKEN is missing in server secrets.");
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
    ? { ...data.photo, url: normalizeVpsPhotoUrl(data.photo.url, cfg.baseUrl) }
    : normalizeVpsPhotoUrl(data?.url, cfg.baseUrl);
  return {
    photo,
    deduplicated: Boolean(data.deduplicated),
  };
}

export async function pushSlotsToVps(slotAssignments) {
  const cfg = getVpsConfig();
  const token = String(process.env.VPS_MEDIA_TOKEN || "").trim();
  if (!cfg.configured || !cfg.baseUrl) {
    throw new Error(cfg.error || "VPS_MEDIA_URL is not configured.");
  }
  if (!token) {
    throw new Error("VPS_MEDIA_TOKEN is missing in server secrets.");
  }

  const normalizedInput = {};
  for (const [key, assigned] of Object.entries(slotAssignments || {})) {
    if (!assigned || typeof assigned !== "object") continue;
    normalizedInput[key] = {
      ...assigned,
      publicUrl: assigned.publicUrl?.startsWith("/uploads/site-photos/")
        ? normalizeVpsPhotoUrl(assigned.publicUrl, cfg.baseUrl)
        : assigned.publicUrl,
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
  const token = String(process.env.VPS_MEDIA_TOKEN || "").trim();
  if (!cfg.configured || !cfg.baseUrl) {
    throw new Error(cfg.error || "VPS_MEDIA_URL is not configured.");
  }
  if (!token) {
    throw new Error("VPS_MEDIA_TOKEN is missing in server secrets.");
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
