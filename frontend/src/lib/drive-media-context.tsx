import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { User } from "firebase/auth";
import {
  classifyOrientation,
  classifyResolution,
  fetchDriveFolders,
  fetchDriveImageBlob,
  fetchHighResDrivePhotos,
  getDriveAccessToken,
  googleDriveSignIn,
  googleDriveSignOut,
  initDriveAuth,
  type DriveFolder,
  type DrivePhoto,
} from "./google-drive";
import {
  getAllBackedUpPhotos,
  removePhotoBackup,
  savePhotoBackup,
} from "./photo-backup-db";
import { md5Buffer } from "./md5";

export type WebsiteImageSlotKey =
  | "heroTemple"
  | "destKerala"
  | "destLadakh"
  | "destRajasthan"
  | "destVaranasi"
  | "destGoa"
  | "destHimalaya"
  | "destTemple"
  | "heritageHampi"
  | "foodThali"
  | "foodChaat"
  | "destFood"
  | "newsletterBg";

export type WebsiteSlotMeta = {
  key: WebsiteImageSlotKey;
  label: string;
  section: string;
  preferredOrientation: "landscape" | "portrait" | "any";
  keywords: string[];
};

export const WEBSITE_IMAGE_SLOTS: WebsiteSlotMeta[] = [
  { key: "heroTemple", label: "Hero Banner", section: "Homepage Hero", preferredOrientation: "landscape", keywords: ["gopuram", "taj mahal", "hero banner"] },
  { key: "destKerala", label: "Kerala Backwaters", section: "Destinations", preferredOrientation: "any", keywords: ["kerala", "backwater", "alleppey", "houseboat", "kumarakom"] },
  { key: "destLadakh", label: "Pangong & Ladakh", section: "Destinations", preferredOrientation: "any", keywords: ["ladakh", "pangong", "leh", "nubra", "zanskar"] },
  { key: "destRajasthan", label: "Royal Rajasthan", section: "Destinations & Planner", preferredOrientation: "any", keywords: ["rajasthan", "jaipur", "udaipur", "jodhpur", "amber fort", "hawa mahal", "jaisalmer"] },
  { key: "destVaranasi", label: "Varanasi Ghats", section: "Destinations & Temples", preferredOrientation: "any", keywords: ["varanasi", "kashi", "banaras", "ganga aarti", "dashashwamedh"] },
  { key: "destGoa", label: "Goa Coastline", section: "Destinations", preferredOrientation: "any", keywords: ["goa", "palolem", "baga", "calangute", "beach", "coastline"] },
  { key: "destHimalaya", label: "Himachal Peaks", section: "Destinations & Adventure", preferredOrientation: "landscape", keywords: ["himachal", "snow-capped", "himalayan mountain", "hampta", "spiti", "manali"] },
  { key: "destTemple", label: "Meenakshi Circuit", section: "Destinations & Temples", preferredOrientation: "any", keywords: ["meenakshi", "madurai", "tamil nadu", "dravidian", "temple mandapam"] },
  { key: "heritageHampi", label: "Hampi Ruins", section: "Heritage Story & Temples", preferredOrientation: "any", keywords: ["hampi", "vijayanagara", "virupaksha", "carved stone", "mandapa pillars", "stone chariot"] },
  { key: "foodThali", label: "South Indian Thali", section: "Food Journey", preferredOrientation: "any", keywords: ["thali", "banana-leaf", "south indian meal"] },
  { key: "foodChaat", label: "Old Delhi Chaat", section: "Food Journey", preferredOrientation: "any", keywords: ["chaat", "golgappa", "chandni chowk", "pani puri"] },
  { key: "destFood", label: "Regional Street Food", section: "Food Journey", preferredOrientation: "any", keywords: ["street food", "culinary", "vada pav", "litti", "dosa", "biryani"] },
  { key: "newsletterBg", label: "Newsletter Backdrop", section: "Newsletter Banner", preferredOrientation: "landscape", keywords: ["newsletter", "sunrise panorama", "sunset panorama"] },
];

export type UploadedSitePhoto = {
  id: string;
  driveFileId?: string;
  name: string;
  identifiedTitle?: string;
  aiCategory?: string;
  aiLocation?: string;
  aiSummary?: string;
  matchedSlotKey?: WebsiteImageSlotKey;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  megapixels: number;
  resolutionTier: "4K+" | "Full HD" | "HD" | "Standard";
  orientation: "landscape" | "portrait" | "square";
  url: string;
  webUrl?: string;
  webSizeBytes?: number;
  isWebpSeedOnly?: boolean;
  seedOriginalBytes?: number;
  source: "upload" | "drive" | "google-photos";
  createdTime?: string;
};

export type UnifiedPhoto = {
  id: string;
  source: "drive" | "upload" | "google-photos";
  driveFileId?: string;
  uploadId?: string;
  publicUrl?: string;
  webUrl?: string;
  webSizeBytes?: number;
  isWebpSeedOnly?: boolean;
  seedOriginalBytes?: number;
  thumbnailLink?: string;
  name: string;
  identifiedTitle?: string;
  aiCategory?: string;
  aiLocation?: string;
  aiSummary?: string;
  matchedSlotKey?: WebsiteImageSlotKey;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  megapixels: number;
  resolutionTier: "4K+" | "Full HD" | "HD" | "Standard";
  orientation: "landscape" | "portrait" | "square";
  cameraModel?: string;
};

export type SlotAssignment = {
  fileId?: string;
  uploadId?: string;
  publicUrl?: string;
  webUrl?: string;
  name: string;
  width: number;
  height: number;
  megapixels: number;
};

export type DuplicatePhotoItem = {
  id: string;
  url: string;
  name: string;
  identifiedTitle?: string;
  aiCategory?: string;
  aiLocation?: string;
  width: number;
  height: number;
  megapixels: number;
  sizeBytes: number;
  orientation: "landscape" | "portrait" | "square";
  resolutionTier: "4K+" | "Full HD" | "HD" | "Standard";
  matchedSlotKey?: WebsiteImageSlotKey;
  activeSlotKeys: WebsiteImageSlotKey[];
};

export type DuplicateCluster = {
  clusterId: string;
  reason: "near-identical" | "same-scene";
  sceneLabel: string;
  keepers: DuplicatePhotoItem[];
  duplicates: DuplicatePhotoItem[];
};

export type DuplicateScanResult = {
  totalPhotos: number;
  duplicateCount: number;
  keptAfterTrimCount: number;
  clusters: DuplicateCluster[];
  aiError: string | null;
};

export type UploadProgressState = {
  total: number;
  processed: number;
  uploaded: number;
  skipped: number;
  failed: number;
  currentFilename: string;
  phase: "hashing" | "uploading" | "verifying";
};

export type FailedUploadItem = {
  id: string;
  filename: string;
  reason: string;
  file: File;
};

export type UploadSummary = {
  total: number;
  uploaded: number;
  skipped: number;
  failed: number;
};

export type MediaDiagnostics = {
  isProduction: boolean;
  runtimeMode: "production" | "development";
  storageKind: "external-persistent" | "project-local";
  uploadsWritable: boolean;
  seedCount: number;
  activePhotoCount: number;
  diskFileCount: number;
  originalFileCount?: number;
  webpSeedOnlyCount?: number;
  samplePhotoUrl: string | null;
  optimizedCount: number;
  pendingOptimizationCount: number;
  totalOriginalBytes: number;
  totalWebBytes: number;
  optimizedOriginalBytes: number;
  isOptimizingWebp: boolean;
};

export type ServeCheckResult = {
  checkedUrl: string | null;
  ok: boolean;
  status: number;
  contentType: string | null;
  checkedAt: number;
  error: string | null;
};

type DriveMediaContextValue = {
  googleUser: User | null;
  accessToken: string | null;
  needsAuth: boolean;
  isConnecting: boolean;
  isLoadingPhotos: boolean;
  isUploading: boolean;
  isSyncingWebsite: boolean;
  isCachingDrive: boolean;
  isSyncingVps: boolean;
  isIdentifyingPhotos: boolean;
  isSavingVpsConfig: boolean;
  isScanningDuplicates: boolean;
  isRemovingDuplicates: boolean;
  isVerifyingServing: boolean;
  isOptimizingWebp: boolean;
  duplicateScanResult: DuplicateScanResult | null;
  needsIdentificationCount: number;
  driveSyncProgress: { total: number; cached: number } | null;
  vpsSyncProgress: { total: number; synced: number } | null;
  uploadProgress: UploadProgressState | null;
  lastUploadSummary: UploadSummary | null;
  failedUploads: FailedUploadItem[];
  mediaDiagnostics: MediaDiagnostics | null;
  serveCheckResult: ServeCheckResult | null;
  driveError: string | null;
  storageMode: "vps-connected" | "vps-error" | "local-fallback";
  vpsHost: string | null;
  vpsError: string | null;
  backupCount: number;
  preferredAccountEmail: string;
  setPreferredAccountEmail: (email: string) => void;
  photos: UnifiedPhoto[];
  marqueePhotos: UnifiedPhoto[];
  drivePhotos: DrivePhoto[];
  uploadedPhotos: UploadedSitePhoto[];
  folders: DriveFolder[];
  selectedFolderId: string;
  setSelectedFolderId: (id: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  slotAssignments: Partial<Record<WebsiteImageSlotKey, SlotAssignment>>;
  connectGoogleDrive: (loginHint?: string) => Promise<void>;
  disconnectGoogleDrive: () => Promise<void>;
  refreshPhotos: (folderId?: string, query?: string) => Promise<void>;
  refreshSiteMedia: () => Promise<void>;
  verifyPhotoServing: (urlOverride?: string) => Promise<ServeCheckResult>;
  optimizeMissingWebp: (force?: boolean) => Promise<{
    generatedCount: number;
    savedBytes: number;
    pendingOptimizationCount: number;
  }>;
  identifyAllPhotos: (force?: boolean) => Promise<{ identified: number; total: number }>;
  scanDuplicates: (maxPerScene?: number) => Promise<DuplicateScanResult>;
  removeDuplicates: (
    removeIds: string[],
    slotTransfers?: Record<string, string>
  ) => Promise<{ removedCount: number; remainingCount: number }>;
  clearDuplicateScan: () => void;
  saveVpsConfig: (vpsMediaUrl: string, vpsMediaToken: string) => Promise<{ connected: boolean; vpsHost: string | null }>;
  disconnectVpsConfig: () => Promise<void>;
  syncToVps: () => Promise<{ synced: number; total: number }>;
  uploadLocalPhotos: (files: FileList | File[]) => Promise<UploadedSitePhoto[]>;
  retryFailedUploads: () => Promise<UploadedSitePhoto[]>;
  clearFailedUploads: () => void;
  importGooglePhotosLink: (url: string) => Promise<UploadedSitePhoto[]>;
  deleteUploadedPhoto: (uploadId: string) => Promise<void>;
  assignPhotoToSlot: (slotKey: WebsiteImageSlotKey, photo: UnifiedPhoto) => Promise<void>;
  assignUrlToSlot: (slotKey: WebsiteImageSlotKey, url: string, label?: string) => Promise<void>;
  clearSlot: (slotKey: WebsiteImageSlotKey) => Promise<void>;
  clearAllSlots: () => Promise<void>;
  autoAssignBestHighResPhotos: (sourcePhotos?: UnifiedPhoto[]) => Promise<number>;
};

const STORAGE_KEY = "pb_drive_slot_assignments_v1";
const PREFERRED_EMAIL_KEY = "pb_preferred_google_email";

const DriveMediaContext = createContext<DriveMediaContextValue | null>(null);

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read image data"));
    reader.readAsDataURL(blob);
  });
}

function isTransientStatus(status: number) {
  return status === 502 || status === 503 || status === 504 || status === 429;
}

async function fetchWithTransientRetry(url: string, init: RequestInit): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, init);
      if (attempt === 0 && isTransientStatus(res.status)) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Network request failed");
}

async function postUploadPayload(payload: {
  filename: string;
  mimeType: string;
  dataUrl: string;
  width?: number;
  height?: number;
  driveFileId?: string;
  originalHash?: string;
  source?: string;
}): Promise<UploadedSitePhoto> {
  const CHUNK_THRESHOLD = 600_000;
  const CHUNK_SIZE = 450_000;
  const { dataUrl, ...meta } = payload;

  if (dataUrl.length > CHUNK_THRESHOLD) {
    const uploadId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `up_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const totalChunks = Math.ceil(dataUrl.length / CHUNK_SIZE);

    for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
      const chunk = dataUrl.slice(chunkIndex * CHUNK_SIZE, (chunkIndex + 1) * CHUNK_SIZE);
      const body =
        chunkIndex === 0
          ? { ...meta, uploadId, chunkIndex, totalChunks, chunk }
          : { uploadId, chunkIndex, totalChunks, chunk };

      const res = await fetchWithTransientRetry("/api/site-media/upload-chunk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.status === 404 && chunkIndex === 0) {
        break;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || `Failed to upload ${payload.filename} (${res.status})`);
      }

      if (chunkIndex === totalChunks - 1) {
        return data as UploadedSitePhoto;
      }
    }
  }

  const res = await fetchWithTransientRetry("/api/site-media/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.message || `Failed to upload ${payload.filename} (${res.status})`);
  }
  return (await res.json()) as UploadedSitePhoto;
}

async function computeFileMd5(file: Blob): Promise<string | undefined> {
  try {
    const buf = await file.arrayBuffer();
    return md5Buffer(buf);
  } catch {
    return undefined;
  }
}

async function prepareUploadPayload(
  file: File,
  precomputedHash?: string
): Promise<{
  filename: string;
  mimeType: string;
  dataUrl: string;
  width: number;
  height: number;
  originalHash?: string;
}> {
  const originalHash = precomputedHash ?? (await computeFileMd5(file));
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unsupported image format: ${file.name}`));
      el.src = objectUrl;
    });

    const width = img.naturalWidth || 0;
    const height = img.naturalHeight || 0;
    const needsResizeOrConvert =
      file.size > 12 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type.toLowerCase());

    if (!needsResizeOrConvert) {
      const dataUrl = await blobToDataUrl(file);
      return {
        filename: file.name,
        mimeType: file.type || "image/jpeg",
        dataUrl,
        width,
        height,
        originalHash,
      };
    }

    // Keep up to 4K resolution (3840px long edge) for crisp high-res display
    const maxEdge = 3840;
    const scale = Math.min(1, maxEdge / Math.max(width || maxEdge, height || maxEdge));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      const dataUrl = await blobToDataUrl(file);
      return {
        filename: file.name,
        mimeType: file.type || "image/jpeg",
        dataUrl,
        width,
        height,
        originalHash,
      };
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    return {
      filename: file.name.replace(/\.[^.]+$/, ".jpg"),
      mimeType: "image/jpeg",
      dataUrl,
      width: targetW,
      height: targetH,
      originalHash,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function DriveMediaProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() => getDriveAccessToken());
  const [needsAuth, setNeedsAuth] = useState<boolean>(() => !getDriveAccessToken());
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoadingPhotos, setIsLoadingPhotos] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isSyncingWebsite, setIsSyncingWebsite] = useState(false);
  const [isCachingDrive, setIsCachingDrive] = useState(false);
  const [isSyncingVps, setIsSyncingVps] = useState(false);
  const [isIdentifyingPhotos, setIsIdentifyingPhotos] = useState(false);
  const [isSavingVpsConfig, setIsSavingVpsConfig] = useState(false);
  const [isScanningDuplicates, setIsScanningDuplicates] = useState(false);
  const [isRemovingDuplicates, setIsRemovingDuplicates] = useState(false);
  const [isVerifyingServing, setIsVerifyingServing] = useState(false);
  const [isOptimizingWebp, setIsOptimizingWebp] = useState(false);
  const [duplicateScanResult, setDuplicateScanResult] = useState<DuplicateScanResult | null>(null);
  const [needsIdentificationCount, setNeedsIdentificationCount] = useState(0);
  const [driveSyncProgress, setDriveSyncProgress] = useState<{
    total: number;
    cached: number;
  } | null>(null);
  const [vpsSyncProgress, setVpsSyncProgress] = useState<{
    total: number;
    synced: number;
  } | null>(null);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const [lastUploadSummary, setLastUploadSummary] = useState<UploadSummary | null>(null);
  const [failedUploads, setFailedUploads] = useState<FailedUploadItem[]>([]);
  const [mediaDiagnostics, setMediaDiagnostics] = useState<MediaDiagnostics | null>(null);
  const [serveCheckResult, setServeCheckResult] = useState<ServeCheckResult | null>(null);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [storageMode, setStorageMode] = useState<"vps-connected" | "vps-error" | "local-fallback">(
    "local-fallback"
  );
  const [vpsHost, setVpsHost] = useState<string | null>(null);
  const [vpsError, setVpsError] = useState<string | null>(null);
  const [backupCount, setBackupCount] = useState<number>(0);
  const [preferredAccountEmail, setPreferredAccountEmailState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(PREFERRED_EMAIL_KEY);
      return saved && saved !== "paryatan886@gmail.com" ? saved : "";
    } catch {
      return "";
    }
  });
  const [drivePhotos, setDrivePhotos] = useState<DrivePhoto[]>([]);
  const [uploadedPhotos, setUploadedPhotos] = useState<UploadedSitePhoto[]>([]);
  const [folders, setFolders] = useState<DriveFolder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [slotAssignments, setSlotAssignments] = useState<
    Partial<Record<WebsiteImageSlotKey, SlotAssignment>>
  >(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const accessTokenRef = useRef<string | null>(accessToken);
  accessTokenRef.current = accessToken;
  const uploadedPhotosRef = useRef<UploadedSitePhoto[]>(uploadedPhotos);
  uploadedPhotosRef.current = uploadedPhotos;
  const cachingInFlightRef = useRef<Set<string>>(new Set());
  const autoAssignRef = useRef<((sourcePhotos?: UnifiedPhoto[]) => Promise<number>) | null>(null);

  const invalidateStoryCaches = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["galleries"] });
    queryClient.invalidateQueries({ queryKey: ["blogs"] });
    queryClient.invalidateQueries({ queryKey: ["reviews"] });
  }, [queryClient]);

  const setPreferredAccountEmail = useCallback((email: string) => {
    setPreferredAccountEmailState(email);
    try {
      localStorage.setItem(PREFERRED_EMAIL_KEY, email);
    } catch {
      // ignore
    }
  }, []);

  const persistSlotsToBackend = useCallback(
    async (next: Partial<Record<WebsiteImageSlotKey, SlotAssignment>>) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      try {
        await fetch("/api/site-media/slots", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slotAssignments: next }),
        });
      } catch {
        // keep localStorage state even if offline
      }
    },
    []
  );

  const syncServerPhotosToBackup = useCallback(async (serverPhotos: UploadedSitePhoto[]) => {
    try {
      const existing = await getAllBackedUpPhotos();
      const existingIds = new Set(existing.map((b) => b.id));
      const missing = serverPhotos.filter((p) => !existingIds.has(p.id) && p.url);
      for (const p of missing.slice(0, 120)) {
        try {
          const res = await fetch(p.url);
          if (!res.ok) continue;
          const blob = await res.blob();
          if (blob.size < 1024) continue;
          await savePhotoBackup({
            id: p.id,
            name: p.name,
            mimeType: p.mimeType || blob.type || "image/jpeg",
            width: p.width,
            height: p.height,
            source: p.source,
            driveFileId: p.driveFileId,
            url: p.url,
            blob,
            savedAt: Date.now(),
          });
        } catch {
          // ignore individual backup fetch failure
        }
      }
    } catch {
      // ignore IndexedDB unavailability
    }
  }, []);

  const restoreBackupsToServer = useCallback(async () => {
    try {
      const backups = await getAllBackedUpPhotos();
      setBackupCount(backups.length);
      if (backups.length === 0) return;

      const restored: UploadedSitePhoto[] = [];
      for (const item of backups) {
        try {
          const dataUrl = await blobToDataUrl(item.blob);
          const saved = await postUploadPayload({
            filename: item.name,
            mimeType: item.mimeType || "image/jpeg",
            dataUrl,
            width: item.width,
            height: item.height,
            driveFileId: item.driveFileId,
            source: item.source,
          });
          restored.push(saved);
          setUploadedPhotos((prev) =>
            prev.some((p) => p.id === saved.id) ? prev : [saved, ...prev]
          );
        } catch {
          // continue restoring remaining items
        }
      }

      if (restored.length > 0) {
        const unifiedRestored: UnifiedPhoto[] = restored.map((u) => ({
          id: u.id,
          source: u.source === "drive" ? "drive" : u.source === "google-photos" ? "google-photos" : "upload",
          driveFileId: u.driveFileId,
          uploadId: u.id,
          publicUrl: u.url,
          webUrl: u.webUrl,
          webSizeBytes: u.webSizeBytes,
          name: u.identifiedTitle || u.name,
          identifiedTitle: u.identifiedTitle,
          aiCategory: u.aiCategory,
          aiLocation: u.aiLocation,
          aiSummary: u.aiSummary,
          matchedSlotKey: u.matchedSlotKey,
          mimeType: u.mimeType,
          sizeBytes: u.sizeBytes,
          width: u.width,
          height: u.height,
          megapixels: u.megapixels,
          resolutionTier: u.resolutionTier,
          orientation: u.orientation,
        }));
        const refreshed = await fetch("/api/site-media").then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (refreshed?.slotAssignments && Object.keys(refreshed.slotAssignments).length > 0) {
          setSlotAssignments(refreshed.slotAssignments);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(refreshed.slotAssignments));
          } catch {
            // ignore
          }
        } else {
          await autoAssignRef.current?.(unifiedRestored);
        }
        invalidateStoryCaches();
      }
    } catch {
      // ignore restore failure
    }
  }, [invalidateStoryCaches]);

  const verifyPhotoServing = useCallback(async (urlOverride?: string): Promise<ServeCheckResult> => {
    const targetUrl =
      urlOverride ||
      uploadedPhotosRef.current.find((p) => p.url)?.url ||
      null;

    if (!targetUrl) {
      const empty: ServeCheckResult = {
        checkedUrl: null,
        ok: false,
        status: 0,
        contentType: null,
        checkedAt: Date.now(),
        error: "No saved photo URL available to verify yet.",
      };
      setServeCheckResult(empty);
      return empty;
    }

    setIsVerifyingServing(true);
    try {
      const separator = targetUrl.includes("?") ? "&" : "?";
      const probeUrl = `${targetUrl}${separator}verify=${Date.now()}`;
      let res = await fetch(probeUrl, { method: "HEAD", cache: "no-store" }).catch(() => null);
      if (!res || res.status === 405) {
        res = await fetch(probeUrl, { method: "GET", cache: "no-store" });
      }
      const contentType = res.headers.get("content-type");
      const ok = Boolean(res.ok && contentType && contentType.toLowerCase().startsWith("image/"));
      const result: ServeCheckResult = {
        checkedUrl: targetUrl,
        ok,
        status: res.status,
        contentType,
        checkedAt: Date.now(),
        error: ok
          ? null
          : !res.ok
          ? `HTTP ${res.status} when loading ${targetUrl}. Check Nginx /uploads/ proxy routing or PM2 process status.`
          : `Expected image/* content-type for ${targetUrl}, received ${contentType || "unknown"} (possible SPA index.html fallback).`,
      };
      setServeCheckResult(result);
      return result;
    } catch (err: any) {
      const result: ServeCheckResult = {
        checkedUrl: targetUrl,
        ok: false,
        status: 0,
        contentType: null,
        checkedAt: Date.now(),
        error: err?.message || `Failed to reach ${targetUrl}`,
      };
      setServeCheckResult(result);
      return result;
    } finally {
      setIsVerifyingServing(false);
    }
  }, []);

  const refreshSiteMedia = useCallback(async () => {
    try {
      const [mediaRes, backups] = await Promise.all([
        fetch("/api/site-media", { cache: "no-store" }),
        getAllBackedUpPhotos().catch(() => []),
      ]);
      setBackupCount(backups.length);
      if (!mediaRes.ok) return;
      const data = await mediaRes.json();
      if (!data) return;

      const mode =
        data.storageMode === "vps-connected" || data.storageMode === "vps-error"
          ? data.storageMode
          : "local-fallback";
      setStorageMode(mode);
      setVpsHost(data.vpsHost ?? null);
      setVpsError(data.vpsError ?? null);
      setNeedsIdentificationCount(Number(data.needsIdentificationCount ?? 0));
      if (data.diagnostics) {
        setMediaDiagnostics(data.diagnostics);
      }

      const serverPhotos = Array.isArray(data.uploadedPhotos) ? data.uploadedPhotos : [];
      setUploadedPhotos(serverPhotos);
      if (data.slotAssignments && typeof data.slotAssignments === "object") {
        setSlotAssignments(data.slotAssignments);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(data.slotAssignments));
        } catch {
          // ignore
        }
      }

      if (serverPhotos.length === 0) {
        await restoreBackupsToServer();
      } else {
        void syncServerPhotosToBackup(serverPhotos);
        void verifyPhotoServing(serverPhotos[0]?.url);
      }
    } catch {
      // fallback cleanly to localStorage state
    }
  }, [restoreBackupsToServer, syncServerPhotosToBackup, verifyPhotoServing]);

  const optimizeMissingWebp = useCallback(
    async (force = false) => {
      setIsOptimizingWebp(true);
      try {
        const res = await fetch("/api/site-media/optimize-webp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.message || "Could not optimize WebP photos right now.");
        }
        if (data?.state) {
          if (Array.isArray(data.state.uploadedPhotos)) {
            setUploadedPhotos(data.state.uploadedPhotos);
          }
          if (data.state.slotAssignments && typeof data.state.slotAssignments === "object") {
            setSlotAssignments(data.state.slotAssignments);
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(data.state.slotAssignments));
            } catch {
              // ignore
            }
          }
          setNeedsIdentificationCount(Number(data.state.needsIdentificationCount ?? 0));
        }
        if (data?.diagnostics) {
          setMediaDiagnostics(data.diagnostics);
        }
        invalidateStoryCaches();
        return {
          generatedCount: Number(data?.generatedCount ?? 0),
          savedBytes: Number(data?.savedBytes ?? 0),
          pendingOptimizationCount: Number(data?.diagnostics?.pendingOptimizationCount ?? 0),
        };
      } finally {
        setIsOptimizingWebp(false);
      }
    },
    [invalidateStoryCaches]
  );

  // Poll diagnostics gently while server background WebP queue finishes initial optimization
  useEffect(() => {
    const isBusy =
      Boolean(mediaDiagnostics?.isOptimizingWebp) ||
      (mediaDiagnostics?.pendingOptimizationCount ?? 0) > 0;
    if (!isBusy || storageMode === "vps-connected") return;

    const timer = window.setInterval(async () => {
      try {
        const res = await fetch("/api/site-media/diagnostics", { cache: "no-store" });
        if (!res.ok) return;
        const diag = (await res.json().catch(() => null)) as MediaDiagnostics | null;
        if (!diag) return;
        setMediaDiagnostics(diag);
        if (!diag.isOptimizingWebp && diag.pendingOptimizationCount === 0) {
          const mediaRes = await fetch("/api/site-media", { cache: "no-store" }).catch(() => null);
          const mediaData = mediaRes?.ok ? await mediaRes.json().catch(() => null) : null;
          if (Array.isArray(mediaData?.uploadedPhotos)) {
            setUploadedPhotos(mediaData.uploadedPhotos);
          }
          if (mediaData?.slotAssignments) {
            setSlotAssignments(mediaData.slotAssignments);
          }
          invalidateStoryCaches();
        }
      } catch {
        // ignore transient poll errors
      }
    }, 3000);

    return () => window.clearInterval(timer);
  }, [
    mediaDiagnostics?.isOptimizingWebp,
    mediaDiagnostics?.pendingOptimizationCount,
    storageMode,
    invalidateStoryCaches,
  ]);

  const identifyAllPhotos = useCallback(
    async (force = false) => {
      setIsIdentifyingPhotos(true);
      setVpsError(null);
      let totalIdentified = 0;
      let latestTotal = uploadedPhotosRef.current.length;
      const chunkSize = 32;

      try {
        let offset = 0;
        for (let round = 0; round < 12; round++) {
          const res = await fetch("/api/site-media/identify-photos", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              force,
              limit: chunkSize,
              offset: force ? offset : 0,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(data?.message || "Could not identify photos right now.");
          }
          if (Array.isArray(data.uploadedPhotos)) {
            setUploadedPhotos(data.uploadedPhotos);
          }
          if (data.slotAssignments && typeof data.slotAssignments === "object") {
            setSlotAssignments(data.slotAssignments);
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(data.slotAssignments));
            } catch {
              // ignore
            }
          }
          const remaining = Number(data.needsIdentificationCount ?? 0);
          setNeedsIdentificationCount(remaining);
          totalIdentified += Number(data.identified ?? 0);
          latestTotal = Number(data.total ?? latestTotal);

          if (force) {
            offset += chunkSize;
            if (offset >= latestTotal) break;
          } else {
            if (remaining <= 0 || Number(data.identified ?? 0) === 0) break;
          }
        }
        invalidateStoryCaches();
        return {
          identified: totalIdentified,
          total: latestTotal,
        };
      } finally {
        setIsIdentifyingPhotos(false);
      }
    },
    [invalidateStoryCaches]
  );

  const scanDuplicates = useCallback(async (maxPerScene = 2) => {
    setIsScanningDuplicates(true);
    try {
      const res = await fetch("/api/site-media/duplicates/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxPerScene }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || "Could not scan photos for duplicates.");
      }
      const parsed: DuplicateScanResult = {
        totalPhotos: Number(data.totalPhotos ?? 0),
        duplicateCount: Number(data.duplicateCount ?? 0),
        keptAfterTrimCount: Number(data.keptAfterTrimCount ?? 0),
        clusters: Array.isArray(data.clusters) ? data.clusters : [],
        aiError: data.aiError ?? null,
      };
      setDuplicateScanResult(parsed);
      return parsed;
    } finally {
      setIsScanningDuplicates(false);
    }
  }, []);

  const clearDuplicateScan = useCallback(() => {
    setDuplicateScanResult(null);
  }, []);

  const removeDuplicates = useCallback(
    async (removeIds: string[], slotTransfers: Record<string, string> = {}) => {
      setIsRemovingDuplicates(true);
      try {
        const res = await fetch("/api/site-media/duplicates/remove", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ removeIds, slotTransfers }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.message || "Failed to remove selected duplicates.");
        }

        const st = data.state;
        if (st) {
          if (Array.isArray(st.uploadedPhotos)) {
            setUploadedPhotos(st.uploadedPhotos);
          }
          if (st.slotAssignments && typeof st.slotAssignments === "object") {
            setSlotAssignments(st.slotAssignments);
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(st.slotAssignments));
            } catch {
              // ignore
            }
          }
          if (typeof st.needsIdentificationCount === "number") {
            setNeedsIdentificationCount(st.needsIdentificationCount);
          }
        }

        await Promise.all(removeIds.map((id) => removePhotoBackup(id).catch(() => {})));
        const remainingBackups = await getAllBackedUpPhotos().catch(() => []);
        setBackupCount(remainingBackups.length);
        setDuplicateScanResult(null);
        invalidateStoryCaches();

        return {
          removedCount: Number(data.removedCount ?? removeIds.length),
          remainingCount: Number(data.remainingCount ?? st?.uploadedPhotos?.length ?? 0),
        };
      } finally {
        setIsRemovingDuplicates(false);
      }
    },
    [invalidateStoryCaches]
  );

  const saveVpsConfig = useCallback(
    async (vpsMediaUrl: string, vpsMediaToken: string) => {
      setIsSavingVpsConfig(true);
      setVpsError(null);
      try {
        const res = await fetch("/api/site-media/vps-config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ vpsMediaUrl, vpsMediaToken }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.message || "Failed to connect to Hostinger VPS.");
        }
        const st = data.state;
        if (st) {
          setStorageMode(st.storageMode ?? "vps-connected");
          setVpsHost(st.vpsHost ?? data.health?.vpsHost ?? null);
          setVpsError(st.vpsError ?? null);
          setNeedsIdentificationCount(Number(st.needsIdentificationCount ?? 0));
          if (Array.isArray(st.uploadedPhotos)) {
            setUploadedPhotos(st.uploadedPhotos);
          }
          if (st.slotAssignments) {
            setSlotAssignments(st.slotAssignments);
          }
        }
        invalidateStoryCaches();
        return {
          connected: Boolean(data.health?.connected ?? true),
          vpsHost: (data.health?.vpsHost ?? st?.vpsHost ?? null) as string | null,
        };
      } catch (err: any) {
        setVpsError(err?.message || "Could not reach VPS receiver.");
        throw err;
      } finally {
        setIsSavingVpsConfig(false);
      }
    },
    [invalidateStoryCaches]
  );

  const disconnectVpsConfig = useCallback(async () => {
    setIsSavingVpsConfig(true);
    try {
      const res = await fetch("/api/site-media/vps-config", { method: "DELETE" });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const st = data.state;
        setStorageMode(st?.storageMode ?? "local-fallback");
        setVpsHost(st?.vpsHost ?? null);
        setVpsError(st?.vpsError ?? null);
        setNeedsIdentificationCount(Number(st?.needsIdentificationCount ?? 0));
        if (Array.isArray(st?.uploadedPhotos)) setUploadedPhotos(st.uploadedPhotos);
        if (st?.slotAssignments) setSlotAssignments(st.slotAssignments);
        invalidateStoryCaches();
      }
    } finally {
      setIsSavingVpsConfig(false);
    }
  }, [invalidateStoryCaches]);

  // Hydrate persistent uploaded photos + slot assignments from server/VPS on mount
  useEffect(() => {
    void refreshSiteMedia();
  }, [refreshSiteMedia]);

  const syncToVps = useCallback(async () => {
    setIsSyncingVps(true);
    setVpsSyncProgress(null);
    setVpsError(null);
    let syncedCount = 0;

    try {
      const serverSyncRes = await fetch("/api/site-media/sync-vps", { method: "POST" });
      if (!serverSyncRes.ok) {
        const err = await serverSyncRes.json().catch(() => ({}));
        throw new Error(err?.message || "Could not connect to VPS storage.");
      }
      const serverSyncData = await serverSyncRes.json();
      syncedCount += Number(serverSyncData?.synced ?? 0);

      const existingIds = new Set(
        (serverSyncData?.state?.uploadedPhotos ?? uploadedPhotosRef.current).map((p: UploadedSitePhoto) => p.id)
      );
      const backups = await getAllBackedUpPhotos().catch(() => []);
      setBackupCount(backups.length);
      const pendingBackups = backups.filter((b) => !existingIds.has(b.id));

      if (pendingBackups.length > 0) {
        setVpsSyncProgress({ total: pendingBackups.length, synced: 0 });
        for (let i = 0; i < pendingBackups.length; i++) {
          const item = pendingBackups[i];
          try {
            const dataUrl = await blobToDataUrl(item.blob);
            await postUploadPayload({
              filename: item.name,
              mimeType: item.mimeType || "image/jpeg",
              dataUrl,
              width: item.width,
              height: item.height,
              driveFileId: item.driveFileId,
              source: item.source,
            });
            syncedCount++;
          } catch {
            // continue syncing remaining backup photos
          } finally {
            setVpsSyncProgress({ total: pendingBackups.length, synced: i + 1 });
          }
        }
      }

      const finalRes = await fetch("/api/site-media");
      const finalData = finalRes.ok ? await finalRes.json() : serverSyncData?.state;
      const finalPhotos: UploadedSitePhoto[] = Array.isArray(finalData?.uploadedPhotos)
        ? finalData.uploadedPhotos
        : [];
      setUploadedPhotos(finalPhotos);
      if (finalData?.slotAssignments) {
        setSlotAssignments(finalData.slotAssignments);
      }
      setStorageMode(finalData?.storageMode ?? "vps-connected");
      setVpsHost(finalData?.vpsHost ?? null);
      setNeedsIdentificationCount(Number(finalData?.needsIdentificationCount ?? 0));
      invalidateStoryCaches();

      return { synced: syncedCount, total: finalPhotos.length };
    } catch (err: any) {
      setVpsError(err?.message || "Failed to push photos to VPS.");
      throw err;
    } finally {
      setIsSyncingVps(false);
      setVpsSyncProgress(null);
    }
  }, [invalidateStoryCaches]);

  const cacheDrivePhotosToServer = useCallback(
    async (loadedPhotos: DrivePhoto[], token: string) => {
      const cachedDriveIds = new Set(
        uploadedPhotosRef.current
          .map((u) => u.driveFileId)
          .filter((id): id is string => Boolean(id))
      );

      const pending = loadedPhotos.filter(
        (d) => !cachedDriveIds.has(d.id) && !cachingInFlightRef.current.has(d.id)
      );
      if (pending.length === 0) return;

      setIsCachingDrive(true);
      setDriveSyncProgress({ total: pending.length, cached: 0 });
      let completed = 0;
      let anySaved = false;

      const workerCount = 2;
      let cursor = 0;

      const worker = async () => {
        while (cursor < pending.length) {
          const item = pending[cursor++];
          if (!item || cachingInFlightRef.current.has(item.id)) continue;
          cachingInFlightRef.current.add(item.id);

          try {
            const blob = await fetchDriveImageBlob(item.id, token, {
              mimeType: item.mimeType,
              thumbnailLink: item.thumbnailLink,
            });
            if (blob && blob.size >= 1024) {
              const file = new File([blob], item.name, {
                type: blob.type || item.mimeType || "image/jpeg",
              });
              const payload = await prepareUploadPayload(file).catch(async () => ({
                filename: item.name,
                mimeType: blob.type || "image/jpeg",
                dataUrl: await blobToDataUrl(blob),
                width: item.width,
                height: item.height,
              }));

              const saved = await postUploadPayload({
                ...payload,
                width: payload.width || item.width,
                height: payload.height || item.height,
                driveFileId: item.id,
                source: "drive",
              });
              anySaved = true;
              void savePhotoBackup({
                id: saved.id,
                name: saved.name,
                mimeType: saved.mimeType || blob.type || "image/jpeg",
                width: saved.width,
                height: saved.height,
                source: saved.source,
                driveFileId: saved.driveFileId,
                url: saved.url,
                blob,
                savedAt: Date.now(),
              });
              setUploadedPhotos((prev) =>
                prev.some((p) => p.id === saved.id) ? prev : [saved, ...prev]
              );
            }
          } catch {
            // Skip unreachable Drive entry without blocking remaining photos
          } finally {
            cachingInFlightRef.current.delete(item.id);
            completed++;
            setDriveSyncProgress({ total: pending.length, cached: completed });
          }
        }
      };

      try {
        await Promise.all(Array.from({ length: workerCount }, () => worker()));
        if (anySaved) {
          invalidateStoryCaches();
        }
      } finally {
        setIsCachingDrive(false);
        setDriveSyncProgress(null);
      }
    },
    [invalidateStoryCaches]
  );

  const loadDriveLibrary = useCallback(
    async (token: string, folderId = selectedFolderId, query = searchQuery) => {
      setIsLoadingPhotos(true);
      setDriveError(null);
      try {
        const [loadedPhotos, loadedFolders] = await Promise.all([
          fetchHighResDrivePhotos(token, { folderId, searchQuery: query }),
          fetchDriveFolders(token).catch(() => []),
        ]);
        setDrivePhotos(loadedPhotos);
        if (loadedFolders.length > 0) {
          setFolders(loadedFolders);
        }
        // Automatically persist Drive photos to server storage so they survive reloads
        void cacheDrivePhotosToServer(loadedPhotos, token);
        return loadedPhotos;
      } catch (err: any) {
        setDriveError(err?.message || "Could not fetch photos from Google Drive.");
        return [];
      } finally {
        setIsLoadingPhotos(false);
      }
    },
    [selectedFolderId, searchQuery, cacheDrivePhotosToServer]
  );

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
        setNeedsAuth(false);
        loadDriveLibrary(token);
      },
      () => {
        setGoogleUser(null);
        setAccessToken(null);
        setNeedsAuth(true);
        setDrivePhotos([]);
      }
    );
    return () => unsubscribe();
  }, []);

  // Merge uploaded photos & Drive photos into a single resolution-ranked photo list
  const photos = useMemo<UnifiedPhoto[]>(() => {
    const byDriveId = new Map<string, UploadedSitePhoto>();
    const list: UnifiedPhoto[] = [];

    for (const u of uploadedPhotos) {
      if (u.driveFileId) byDriveId.set(u.driveFileId, u);
      list.push({
        id: u.id,
        source: u.source === "drive" ? "drive" : u.source === "google-photos" ? "google-photos" : "upload",
        driveFileId: u.driveFileId,
        uploadId: u.id,
        publicUrl: u.url,
        webUrl: u.webUrl,
        webSizeBytes: u.webSizeBytes,
        isWebpSeedOnly: u.isWebpSeedOnly,
        seedOriginalBytes: u.seedOriginalBytes,
        name: u.identifiedTitle || u.name,
        identifiedTitle: u.identifiedTitle,
        aiCategory: u.aiCategory,
        aiLocation: u.aiLocation,
        aiSummary: u.aiSummary,
        matchedSlotKey: u.matchedSlotKey,
        mimeType: u.mimeType,
        sizeBytes: u.sizeBytes,
        width: u.width,
        height: u.height,
        megapixels: u.megapixels,
        resolutionTier: u.resolutionTier || classifyResolution(u.width, u.height),
        orientation: u.orientation || classifyOrientation(u.width, u.height),
      });
    }

    for (const d of drivePhotos) {
      if (byDriveId.has(d.id)) continue;
      list.push({
        id: d.id,
        source: "drive",
        driveFileId: d.id,
        thumbnailLink: d.thumbnailLink,
        name: d.name,
        mimeType: d.mimeType,
        sizeBytes: d.sizeBytes,
        width: d.width,
        height: d.height,
        megapixels: d.megapixels,
        resolutionTier: d.resolutionTier,
        orientation: d.orientation,
        cameraModel: d.cameraModel,
      });
    }

    return list.sort((a, b) => {
      const pixDiff = b.width * b.height - a.width * a.height;
      if (pixDiff !== 0) return pixDiff;
      return b.sizeBytes - a.sizeBytes;
    });
  }, [uploadedPhotos, drivePhotos]);

  // Photos not assigned to any specific destination/food entity belong cleanly in the Hero Marquee
  const marqueePhotos = useMemo<UnifiedPhoto[]>(() => {
    const assignedUploadIds = new Set<string>();
    const assignedUrls = new Set<string>();
    const assignedFileIds = new Set<string>();

    for (const slot of Object.values(slotAssignments)) {
      if (!slot) continue;
      if (slot.uploadId) assignedUploadIds.add(slot.uploadId);
      if (slot.publicUrl) assignedUrls.add(slot.publicUrl);
      if (slot.fileId) assignedFileIds.add(slot.fileId);
    }

    const unmapped = photos.filter((p) => {
      if (p.uploadId && assignedUploadIds.has(p.uploadId)) return false;
      if (p.publicUrl && assignedUrls.has(p.publicUrl)) return false;
      if (p.driveFileId && assignedFileIds.has(p.driveFileId)) return false;
      return true;
    });

    return unmapped.length > 0 ? unmapped : photos;
  }, [photos, slotAssignments]);

  const ensurePersistedPhoto = useCallback(
    async (photo: UnifiedPhoto): Promise<SlotAssignment> => {
      if (photo.publicUrl) {
        return {
          fileId: photo.driveFileId,
          uploadId: photo.uploadId,
          publicUrl: photo.publicUrl,
          webUrl: photo.webUrl,
          name: photo.name,
          width: photo.width,
          height: photo.height,
          megapixels: photo.megapixels,
        };
      }

      const token = accessTokenRef.current;
      if (photo.driveFileId && token) {
        try {
          const blob = await fetchDriveImageBlob(photo.driveFileId, token, {
            mimeType: photo.mimeType,
            thumbnailLink: photo.thumbnailLink,
          });
          if (blob) {
            const dataUrl = await blobToDataUrl(blob);
            const saved = await postUploadPayload({
              filename: photo.name,
              mimeType: blob.type || "image/jpeg",
              dataUrl,
              width: photo.width,
              height: photo.height,
              driveFileId: photo.driveFileId,
              source: "drive",
            });
            setUploadedPhotos((prev) =>
              prev.some((p) => p.id === saved.id) ? prev : [saved, ...prev]
            );
            return {
              fileId: photo.driveFileId,
              uploadId: saved.id,
              publicUrl: saved.url,
              webUrl: saved.webUrl,
              name: saved.name,
              width: saved.width,
              height: saved.height,
              megapixels: saved.megapixels,
            };
          }
        } catch {
          // fallback cleanly to ephemeral Drive fileId if upload fails
        }
      }

      return {
        fileId: photo.driveFileId || photo.id,
        name: photo.name,
        width: photo.width,
        height: photo.height,
        megapixels: photo.megapixels,
      };
    },
    []
  );

  const autoAssignBestHighResPhotos = useCallback(
    async (sourcePhotos?: UnifiedPhoto[]) => {
      const pool = sourcePhotos ?? photos;
      if (pool.length === 0) return 0;

      setIsSyncingWebsite(true);
      try {
        const highResPool = pool.filter(
          (p) => p.width >= 1000 || p.height >= 1000 || p.sizeBytes >= 250_000
        );
        const candidates = highResPool.length >= 4 ? highResPool : pool;

        const usedIds = new Set<string>();
        const chosenBySlot: Array<{ slot: WebsiteSlotMeta; photo: UnifiedPhoto }> = [];

        for (const slot of WEBSITE_IMAGE_SLOTS) {
          const orientationOk = (p: UnifiedPhoto) =>
            slot.preferredOrientation === "any" ||
            p.orientation === slot.preferredOrientation;

          // 1. Prefer verified AI-identified slot match
          const aiMatches = candidates
            .filter(
              (p) =>
                !usedIds.has(p.id) &&
                p.matchedSlotKey === slot.key &&
                orientationOk(p)
            )
            .sort((a, b) => b.width * b.height - a.width * a.height);

          // 2. Fallback to filename/AI-description keyword match
          const keywordMatches = candidates
            .filter((p) => {
              if (usedIds.has(p.id)) return false;
              const searchable = `${p.name} ${p.identifiedTitle || ""} ${p.aiLocation || ""} ${p.aiSummary || ""}`.toLowerCase();
              const isPortraitSelfie =
                searchable.includes("portrait") && slot.key !== "heroTemple";
              if (isPortraitSelfie) return false;
              const keywordHit = slot.keywords.some((kw) => searchable.includes(kw));
              return keywordHit && orientationOk(p);
            })
            .sort((a, b) => {
              const score = (item: UnifiedPhoto) => {
                const searchable = `${item.name} ${item.identifiedTitle || ""} ${item.aiLocation || ""}`.toLowerCase();
                return slot.keywords.reduce(
                  (acc, kw) => acc + (searchable.includes(kw) ? 1 : 0),
                  0
                );
              };
              return score(b) - score(a);
            });

          const best = aiMatches[0] || keywordMatches[0];
          if (best) {
            usedIds.add(best.id);
            chosenBySlot.push({ slot, photo: best });
          }
        }

        // Persist unique chosen Drive photos to backend so they stay visible after reload
        const persistedByPhotoId = new Map<string, SlotAssignment>();
        const uniquePhotos = Array.from(
          new Map(chosenBySlot.map((c) => [c.photo.id, c.photo])).values()
        );
        for (const photo of uniquePhotos) {
          const assignment = await ensurePersistedPhoto(photo);
          persistedByPhotoId.set(photo.id, assignment);
        }

        const nextAssignments: Partial<Record<WebsiteImageSlotKey, SlotAssignment>> = {};
        for (const { slot, photo } of chosenBySlot) {
          const assignment = persistedByPhotoId.get(photo.id);
          if (assignment) {
            nextAssignments[slot.key] = assignment;
          }
        }

        setSlotAssignments(nextAssignments);
        await persistSlotsToBackend(nextAssignments);
        return Object.keys(nextAssignments).length;
      } finally {
        setIsSyncingWebsite(false);
      }
    },
    [photos, ensurePersistedPhoto, persistSlotsToBackend]
  );
  autoAssignRef.current = autoAssignBestHighResPhotos;

  const connectGoogleDrive = useCallback(
    async (loginHint?: string) => {
      setIsConnecting(true);
      setDriveError(null);
      try {
        const hint = loginHint ?? preferredAccountEmail;
        const result = await googleDriveSignIn(hint);
        if (result) {
          if (result.user.email) {
            setPreferredAccountEmail(result.user.email);
          }
          setGoogleUser(result.user);
          setAccessToken(result.accessToken);
          setNeedsAuth(false);
          const loaded = await loadDriveLibrary(result.accessToken);
          if (loaded.length > 0 && Object.keys(slotAssignments).length === 0) {
            const unifiedLoaded: UnifiedPhoto[] = loaded.map((d) => ({
              id: d.id,
              source: "drive",
              driveFileId: d.id,
              thumbnailLink: d.thumbnailLink,
              name: d.name,
              mimeType: d.mimeType,
              sizeBytes: d.sizeBytes,
              width: d.width,
              height: d.height,
              megapixels: d.megapixels,
              resolutionTier: d.resolutionTier,
              orientation: d.orientation,
              cameraModel: d.cameraModel,
            }));
            await autoAssignBestHighResPhotos(unifiedLoaded);
          }
        }
      } catch (err: any) {
        const msg = String(err?.message || "");
        if (msg.includes("popup-closed") || msg.includes("access_denied") || msg.includes("403")) {
          setDriveError(
            "Google sign-in was closed or blocked (if you saw Error 403: access_denied, add paryatan886@gmail.com to Test Users in Google Cloud Console, sign in with your developer Google account, or upload photos directly below)."
          );
        } else {
          setDriveError(msg || "Google sign-in was cancelled or failed.");
        }
      } finally {
        setIsConnecting(false);
      }
    },
    [
      preferredAccountEmail,
      setPreferredAccountEmail,
      loadDriveLibrary,
      slotAssignments,
      autoAssignBestHighResPhotos,
    ]
  );

  const disconnectGoogleDrive = useCallback(async () => {
    await googleDriveSignOut();
    setGoogleUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
    setDrivePhotos([]);
    setFolders([]);
  }, []);

  const refreshPhotos = useCallback(
    async (folderId?: string, query?: string) => {
      if (!accessToken) return;
      await loadDriveLibrary(
        accessToken,
        folderId ?? selectedFolderId,
        query ?? searchQuery
      );
    },
    [accessToken, loadDriveLibrary, selectedFolderId, searchQuery]
  );

  const runBatchUploadFiles = useCallback(
    async (fileArray: File[]) => {
      if (fileArray.length === 0) {
        throw new Error("Please select image files (JPG, PNG, WebP).");
      }
      setIsUploading(true);
      setDriveError(null);
      setFailedUploads([]);
      const savedList: UploadedSitePhoto[] = [];
      const failures: FailedUploadItem[] = [];
      let skippedCount = 0;

      try {
        setUploadProgress({
          total: fileArray.length,
          processed: 0,
          uploaded: 0,
          skipped: 0,
          failed: 0,
          currentFilename: "Checking already-saved photos...",
          phase: "hashing",
        });

        const hashedItems: Array<{ file: File; hash?: string }> = [];
        for (let i = 0; i < fileArray.length; i++) {
          const file = fileArray[i];
          const hash = await computeFileMd5(file);
          hashedItems.push({ file, hash });
        }

        let existingHashSet = new Set<string>();
        const allHashes = hashedItems
          .map((item) => item.hash)
          .filter((h): h is string => Boolean(h));

        if (allHashes.length > 0) {
          try {
            const checkRes = await fetch("/api/site-media/check-existing", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ hashes: allHashes }),
            });
            if (checkRes.ok) {
              const checkData = await checkRes.json().catch(() => ({}));
              if (Array.isArray(checkData?.existingHashes)) {
                existingHashSet = new Set(
                  checkData.existingHashes.map((h: string) => h.toLowerCase())
                );
              }
            }
          } catch {
            // If pre-check fails, proceed cleanly to normal upload
          }
        }

        const pendingItems: Array<{ file: File; hash?: string }> = [];
        for (const item of hashedItems) {
          if (item.hash && existingHashSet.has(item.hash.toLowerCase())) {
            skippedCount++;
          } else {
            pendingItems.push(item);
          }
        }

        let processed = skippedCount;
        setUploadProgress({
          total: fileArray.length,
          processed,
          uploaded: 0,
          skipped: skippedCount,
          failed: 0,
          currentFilename:
            pendingItems[0]?.file.name || "All selected photos already saved on server",
          phase: "uploading",
        });

        for (let i = 0; i < pendingItems.length; i++) {
          const { file, hash } = pendingItems[i];
          setUploadProgress({
            total: fileArray.length,
            processed,
            uploaded: savedList.length,
            skipped: skippedCount,
            failed: failures.length,
            currentFilename: file.name,
            phase: "uploading",
          });

          try {
            const payload = await prepareUploadPayload(file, hash);
            const saved = await postUploadPayload({
              ...payload,
              source: "upload",
            });
            savedList.push(saved);
            setUploadedPhotos((prev) => [
              saved,
              ...prev.filter((p) => p.id !== saved.id),
            ]);
            void savePhotoBackup({
              id: saved.id,
              name: saved.name,
              mimeType: saved.mimeType || file.type || "image/jpeg",
              width: saved.width,
              height: saved.height,
              source: saved.source,
              driveFileId: saved.driveFileId,
              url: saved.url,
              blob: file,
              savedAt: Date.now(),
            });
          } catch (err: any) {
            failures.push({
              id: `${file.name}-${file.size}-${i}`,
              filename: file.name,
              reason: err?.message || "Upload interrupted",
              file,
            });
          } finally {
            processed++;
            setUploadProgress({
              total: fileArray.length,
              processed,
              uploaded: savedList.length,
              skipped: skippedCount,
              failed: failures.length,
              currentFilename: file.name,
              phase: "uploading",
            });
          }
        }

        setFailedUploads(failures);
        setLastUploadSummary({
          total: fileArray.length,
          uploaded: savedList.length,
          skipped: skippedCount,
          failed: failures.length,
        });

        // Pull authoritative server state (curated AI titles, slots, diagnostics)
        setUploadProgress({
          total: fileArray.length,
          processed: fileArray.length,
          uploaded: savedList.length,
          skipped: skippedCount,
          failed: failures.length,
          currentFilename: "Verifying image delivery over HTTPS...",
          phase: "verifying",
        });

        const freshRes = await fetch("/api/site-media", { cache: "no-store" }).catch(() => null);
        if (freshRes?.ok) {
          const freshData = await freshRes.json().catch(() => null);
          if (freshData) {
            if (Array.isArray(freshData.uploadedPhotos)) {
              setUploadedPhotos(freshData.uploadedPhotos);
            }
            if (freshData.slotAssignments) {
              setSlotAssignments(freshData.slotAssignments);
              try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(freshData.slotAssignments));
              } catch {
                // ignore
              }
            }
            if (freshData.diagnostics) {
              setMediaDiagnostics(freshData.diagnostics);
            }
            setNeedsIdentificationCount(Number(freshData.needsIdentificationCount ?? 0));
          }
        }

        const verifyTarget = savedList[0]?.url || uploadedPhotosRef.current[0]?.url;
        if (verifyTarget) {
          await verifyPhotoServing(verifyTarget);
        }

        if (savedList.length > 0) {
          invalidateStoryCaches();
        }
        return savedList;
      } finally {
        setIsUploading(false);
        setUploadProgress(null);
      }
    },
    [invalidateStoryCaches, verifyPhotoServing]
  );

  const uploadLocalPhotos = useCallback(
    async (files: FileList | File[]) => {
      const fileArray = Array.from(files).filter(
        (f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|avif|heic|heif)$/i.test(f.name)
      );
      return runBatchUploadFiles(fileArray);
    },
    [runBatchUploadFiles]
  );

  const retryFailedUploads = useCallback(async () => {
    if (failedUploads.length === 0) return [];
    const retryFiles = failedUploads.map((item) => item.file);
    return runBatchUploadFiles(retryFiles);
  }, [failedUploads, runBatchUploadFiles]);

  const clearFailedUploads = useCallback(() => {
    setFailedUploads([]);
  }, []);

  const importGooglePhotosLink = useCallback(
    async (url: string) => {
      setIsUploading(true);
      setDriveError(null);
      try {
        const res = await fetch("/api/site-media/import-google-photos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.message || "Could not import photos from that Google Photos link.");
        }
        const imported: UploadedSitePhoto[] = data.imported ?? [];
        if (imported.length > 0) {
          setUploadedPhotos((prev) => {
            const existingIds = new Set(imported.map((s) => s.id));
            return [...imported, ...prev.filter((p) => !existingIds.has(p.id))];
          });
          void syncServerPhotosToBackup(imported);
          invalidateStoryCaches();
        }
        return imported;
      } finally {
        setIsUploading(false);
      }
    },
    [invalidateStoryCaches, syncServerPhotosToBackup]
  );

  const deleteUploadedPhoto = useCallback(
    async (uploadId: string) => {
      const res = await fetch(`/api/site-media/uploads/${encodeURIComponent(uploadId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        const data = await res.json();
        setUploadedPhotos(data.uploadedPhotos ?? []);
        setSlotAssignments(data.slotAssignments ?? {});
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(data.slotAssignments ?? {}));
        } catch {
          // ignore
        }
        void removePhotoBackup(uploadId);
        invalidateStoryCaches();
      }
    },
    [invalidateStoryCaches]
  );

  const assignPhotoToSlot = useCallback(
    async (slotKey: WebsiteImageSlotKey, photo: UnifiedPhoto) => {
      setIsSyncingWebsite(true);
      try {
        const assignment = await ensurePersistedPhoto(photo);
        setSlotAssignments((prev) => {
          const next = { ...prev, [slotKey]: assignment };
          persistSlotsToBackend(next);
          return next;
        });
      } finally {
        setIsSyncingWebsite(false);
      }
    },
    [ensurePersistedPhoto, persistSlotsToBackend]
  );

  const assignUrlToSlot = useCallback(
    async (slotKey: WebsiteImageSlotKey, url: string, label = "Linked Photo") => {
      const cleanUrl = url.trim();
      if (!cleanUrl) return;
      const assignment: SlotAssignment = {
        publicUrl: cleanUrl,
        name: label,
        width: 1920,
        height: 1080,
        megapixels: 2.1,
      };
      setSlotAssignments((prev) => {
        const next = { ...prev, [slotKey]: assignment };
        persistSlotsToBackend(next);
        return next;
      });
    },
    [persistSlotsToBackend]
  );

  const clearSlot = useCallback(
    async (slotKey: WebsiteImageSlotKey) => {
      setSlotAssignments((prev) => {
        const next = { ...prev };
        delete next[slotKey];
        persistSlotsToBackend(next);
        return next;
      });
    },
    [persistSlotsToBackend]
  );

  const clearAllSlots = useCallback(async () => {
    setSlotAssignments({});
    await persistSlotsToBackend({});
  }, [persistSlotsToBackend]);

  return (
    <DriveMediaContext.Provider
      value={{
        googleUser,
        accessToken,
        needsAuth,
        isConnecting,
        isLoadingPhotos,
        isUploading,
        isSyncingWebsite,
        isCachingDrive,
        isSyncingVps,
        isIdentifyingPhotos,
        isSavingVpsConfig,
        isScanningDuplicates,
        isRemovingDuplicates,
        isVerifyingServing,
        isOptimizingWebp,
        duplicateScanResult,
        needsIdentificationCount,
        driveSyncProgress,
        vpsSyncProgress,
        uploadProgress,
        lastUploadSummary,
        failedUploads,
        mediaDiagnostics,
        serveCheckResult,
        driveError,
        storageMode,
        vpsHost,
        vpsError,
        backupCount,
        preferredAccountEmail,
        setPreferredAccountEmail,
        photos,
        marqueePhotos,
        drivePhotos,
        uploadedPhotos,
        folders,
        selectedFolderId,
        setSelectedFolderId,
        searchQuery,
        setSearchQuery,
        slotAssignments,
        connectGoogleDrive,
        disconnectGoogleDrive,
        refreshPhotos,
        refreshSiteMedia,
        verifyPhotoServing,
        optimizeMissingWebp,
        identifyAllPhotos,
        scanDuplicates,
        removeDuplicates,
        clearDuplicateScan,
        saveVpsConfig,
        disconnectVpsConfig,
        syncToVps,
        uploadLocalPhotos,
        retryFailedUploads,
        clearFailedUploads,
        importGooglePhotosLink,
        deleteUploadedPhoto,
        assignPhotoToSlot,
        assignUrlToSlot,
        clearSlot,
        clearAllSlots,
        autoAssignBestHighResPhotos,
      }}
    >
      {children}
    </DriveMediaContext.Provider>
  );
}

export function useDriveMedia() {
  const ctx = useContext(DriveMediaContext);
  if (!ctx) {
    throw new Error("useDriveMedia must be used within a DriveMediaProvider");
  }
  return ctx;
}
