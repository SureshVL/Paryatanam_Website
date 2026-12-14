import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  type User,
} from "firebase/auth";
import firebaseConfig from "../../../firebase-applet-config.json";

export const DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive.readonly"] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

function buildProvider(loginHint?: string) {
  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {
    prompt: "select_account",
  };
  if (loginHint?.trim()) {
    params.login_hint = loginHint.trim();
  }
  provider.setCustomParameters(params);
  return provider;
}

let isSigningIn = false;
// Strictly in-memory token cache (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

// In-memory Blob URL cache for authenticated Drive images
const blobUrlCache = new Map<string, string>();
const inFlightFetches = new Map<string, Promise<string | null>>();

export function revokeAllDriveBlobUrls() {
  for (const url of blobUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  blobUrlCache.clear();
  inFlightFetches.clear();
}

export const initDriveAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      revokeAllDriveBlobUrls();
      onAuthFailure?.();
    }
  });
};

export const googleDriveSignIn = async (
  loginHint?: string
): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  try {
    isSigningIn = true;
    const provider = buildProvider(loginHint);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error("Failed to obtain Google Drive access token from sign-in.");
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getDriveAccessToken = (): string | null => cachedAccessToken;

export const googleDriveSignOut = async () => {
  cachedAccessToken = null;
  revokeAllDriveBlobUrls();
  await auth.signOut();
};

export type DriveFolder = {
  id: string;
  name: string;
};

export type DrivePhoto = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  megapixels: number;
  resolutionTier: "4K+" | "Full HD" | "HD" | "Standard";
  orientation: "landscape" | "portrait" | "square";
  qualityScore: number;
  cameraMake?: string;
  cameraModel?: string;
  createdTime?: string;
  thumbnailLink?: string;
  parents?: string[];
};

export function classifyResolution(width: number, height: number): DrivePhoto["resolutionTier"] {
  const maxDim = Math.max(width, height);
  const minDim = Math.min(width, height);
  if (maxDim >= 3200 || minDim >= 2000) return "4K+";
  if (maxDim >= 1800 || minDim >= 1000) return "Full HD";
  if (maxDim >= 1200 || minDim >= 720) return "HD";
  return "Standard";
}

export function classifyOrientation(width: number, height: number): DrivePhoto["orientation"] {
  if (!width || !height) return "landscape";
  const ratio = width / height;
  if (ratio > 1.12) return "landscape";
  if (ratio < 0.88) return "portrait";
  return "square";
}

export async function fetchDriveFolders(accessToken: string): Promise<DriveFolder[]> {
  const allFolders: DriveFolder[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 10; page++) {
    const params = new URLSearchParams({
      q: "mimeType = 'application/vnd.google-apps.folder' and trashed = false",
      fields: "nextPageToken, files(id, name)",
      pageSize: "100",
      orderBy: "name",
      includeItemsFromAllDrives: "true",
      supportsAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);

    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      throw new Error(`Failed to list Drive folders (${res.status})`);
    }
    const data = await res.json();
    if (Array.isArray(data.files)) {
      allFolders.push(...data.files);
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  return allFolders;
}

export async function fetchHighResDrivePhotos(
  accessToken: string,
  options?: { folderId?: string; searchQuery?: string; pageSize?: number; maxPages?: number }
): Promise<DrivePhoto[]> {
  const clauses = ["mimeType contains 'image/'", "trashed = false"];
  if (options?.folderId && options.folderId !== "all") {
    clauses.push(`'${options.folderId.replace(/'/g, "\\'")}' in parents`);
  }
  if (options?.searchQuery?.trim()) {
    const safe = options.searchQuery.trim().replace(/'/g, "\\'");
    clauses.push(`name contains '${safe}'`);
  }

  const rawFiles: any[] = [];
  let pageToken: string | undefined;
  const maxPages = options?.maxPages ?? 12;

  for (let page = 0; page < maxPages; page++) {
    const params = new URLSearchParams({
      q: clauses.join(" and "),
      fields:
        "nextPageToken, files(id,name,mimeType,size,thumbnailLink,imageMediaMetadata(width,height,cameraMake,cameraModel,time),createdTime,parents)",
      pageSize: String(options?.pageSize ?? 100),
      orderBy: "createdTime desc",
      includeItemsFromAllDrives: "true",
      supportsAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);

    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || `Failed to load Google Drive photos (${res.status})`);
    }

    const data = await res.json();
    if (Array.isArray(data.files)) {
      rawFiles.push(...data.files);
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  const mapped: DrivePhoto[] = rawFiles.map((file) => {
    const width = Number(file.imageMediaMetadata?.width ?? 0);
    const height = Number(file.imageMediaMetadata?.height ?? 0);
    const sizeBytes = Number(file.size ?? 0);
    const pixels = width * height;
    const megapixels = pixels > 0 ? Number((pixels / 1_000_000).toFixed(1)) : 0;
    const resolutionTier = classifyResolution(width, height);
    const orientation = classifyOrientation(width, height);

    let qualityScore =
      pixels > 0
        ? Math.min(80, Math.round(megapixels * 6))
        : Math.min(40, Math.round(sizeBytes / 100_000));
    if (file.imageMediaMetadata?.cameraModel) qualityScore += 10;
    if (width >= 1920 || height >= 1920) qualityScore += 10;

    return {
      id: file.id,
      name: file.name,
      mimeType: file.mimeType,
      sizeBytes,
      width,
      height,
      megapixels,
      resolutionTier,
      orientation,
      qualityScore: Math.min(100, qualityScore),
      cameraMake: file.imageMediaMetadata?.cameraMake,
      cameraModel: file.imageMediaMetadata?.cameraModel,
      createdTime: file.imageMediaMetadata?.time ?? file.createdTime,
      thumbnailLink: file.thumbnailLink,
      parents: file.parents,
    };
  });

  return mapped.sort((a, b) => {
    const pixDiff = b.width * b.height - a.width * a.height;
    if (pixDiff !== 0) return pixDiff;
    return b.sizeBytes - a.sizeBytes;
  });
}

const MAX_CONCURRENT = 4;
let activeCount = 0;
const queue: Array<() => void> = [];

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const run = () => {
      activeCount++;
      task()
        .then(resolve)
        .catch(reject)
        .finally(() => {
          activeCount--;
          const next = queue.shift();
          if (next) next();
        });
    };
    if (activeCount < MAX_CONCURRENT) {
      run();
    } else {
      queue.push(run);
    }
  });
}

const BROWSER_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

function upgradeThumbnailUrl(thumbnailLink?: string): string | null {
  if (!thumbnailLink) return null;
  if (/=s\d+/.test(thumbnailLink)) {
    return thumbnailLink.replace(/=s\d+[^&]*/, "=s2400");
  }
  return thumbnailLink;
}

export async function fetchDriveImageBlob(
  fileId: string,
  accessToken: string,
  options?: { mimeType?: string; thumbnailLink?: string }
): Promise<Blob | null> {
  const canRenderDirect = !options?.mimeType || BROWSER_IMAGE_MIMES.has(options.mimeType.toLowerCase());

  if (canRenderDirect) {
    try {
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (res.ok) {
        return await res.blob();
      }
    } catch {
      // fall through to high-res thumbnail fallback
    }
  }

  const hiResThumb = upgradeThumbnailUrl(options?.thumbnailLink);
  if (hiResThumb) {
    try {
      const res = await fetch(hiResThumb, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        return await res.blob();
      }
    } catch {
      try {
        const res = await fetch(hiResThumb);
        if (res.ok) return await res.blob();
      } catch {
        return null;
      }
    }
  }

  return null;
}

export async function fetchDriveImageBlobUrl(
  fileId: string,
  accessToken: string,
  options?: { mimeType?: string; thumbnailLink?: string }
): Promise<string | null> {
  if (!fileId || !accessToken) return null;

  const existing = blobUrlCache.get(fileId);
  if (existing) return existing;

  const pending = inFlightFetches.get(fileId);
  if (pending) return pending;

  const promise = enqueue(async () => {
    try {
      const blob = await fetchDriveImageBlob(fileId, accessToken, options);
      if (!blob) return null;
      const objectUrl = URL.createObjectURL(blob);
      blobUrlCache.set(fileId, objectUrl);
      return objectUrl;
    } catch {
      return null;
    } finally {
      inFlightFetches.delete(fileId);
    }
  });

  inFlightFetches.set(fileId, promise);
  return promise;
}
