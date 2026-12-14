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
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  megapixels: number;
  resolutionTier: "4K+" | "Full HD" | "HD" | "Standard";
  orientation: "landscape" | "portrait" | "square";
  url: string;
  source: "upload" | "drive" | "google-photos";
  createdTime?: string;
};

export type UnifiedPhoto = {
  id: string;
  source: "drive" | "upload" | "google-photos";
  driveFileId?: string;
  uploadId?: string;
  publicUrl?: string;
  thumbnailLink?: string;
  name: string;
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
  name: string;
  width: number;
  height: number;
  megapixels: number;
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
  driveSyncProgress: { total: number; cached: number } | null;
  driveError: string | null;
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
  uploadLocalPhotos: (files: FileList | File[]) => Promise<UploadedSitePhoto[]>;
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

async function prepareUploadPayload(file: File): Promise<{
  filename: string;
  mimeType: string;
  dataUrl: string;
  width: number;
  height: number;
}> {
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
      return { filename: file.name, mimeType: file.type || "image/jpeg", dataUrl, width, height };
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    return {
      filename: file.name.replace(/\.[^.]+$/, ".jpg"),
      mimeType: "image/jpeg",
      dataUrl,
      width: targetW,
      height: targetH,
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
  const [driveSyncProgress, setDriveSyncProgress] = useState<{
    total: number;
    cached: number;
  } | null>(null);
  const [driveError, setDriveError] = useState<string | null>(null);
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

  const invalidateStoryCaches = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["galleries"] });
    queryClient.invalidateQueries({ queryKey: ["blogs"] });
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

  // Hydrate persistent uploaded photos + slot assignments from server on mount
  useEffect(() => {
    let active = true;
    fetch("/api/site-media")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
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
      })
      .catch(() => {
        // fallback cleanly to localStorage state
      });
    return () => {
      active = false;
    };
  }, []);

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

              const res = await fetch("/api/site-media/upload", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  ...payload,
                  width: payload.width || item.width,
                  height: payload.height || item.height,
                  driveFileId: item.id,
                  source: "drive",
                }),
              });
              if (res.ok) {
                const saved: UploadedSitePhoto = await res.json();
                anySaved = true;
                setUploadedPhotos((prev) =>
                  prev.some((p) => p.id === saved.id) ? prev : [saved, ...prev]
                );
              }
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
        name: u.name,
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
            const res = await fetch("/api/site-media/upload", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                filename: photo.name,
                mimeType: blob.type || "image/jpeg",
                dataUrl,
                width: photo.width,
                height: photo.height,
                driveFileId: photo.driveFileId,
                source: "drive",
              }),
            });
            if (res.ok) {
              const saved: UploadedSitePhoto = await res.json();
              setUploadedPhotos((prev) =>
                prev.some((p) => p.id === saved.id) ? prev : [saved, ...prev]
              );
              return {
                fileId: photo.driveFileId,
                uploadId: saved.id,
                publicUrl: saved.url,
                name: saved.name,
                width: saved.width,
                height: saved.height,
                megapixels: saved.megapixels,
              };
            }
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
          const matches = candidates
            .filter((p) => {
              if (usedIds.has(p.id)) return false;
              const lowerName = p.name.toLowerCase();
              const isPortraitSelfie =
                lowerName.includes("portrait") && slot.key !== "heroTemple";
              if (isPortraitSelfie) return false;
              const keywordHit = slot.keywords.some((kw) => lowerName.includes(kw));
              const orientationOk =
                slot.preferredOrientation === "any" ||
                p.orientation === slot.preferredOrientation;
              return keywordHit && orientationOk;
            })
            .sort((a, b) => {
              const score = (item: UnifiedPhoto) =>
                slot.keywords.reduce(
                  (acc, kw) => acc + (item.name.toLowerCase().includes(kw) ? 1 : 0),
                  0
                );
              return score(b) - score(a);
            });

          const best = matches[0];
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

  const uploadLocalPhotos = useCallback(
    async (files: FileList | File[]) => {
      const fileArray = Array.from(files).filter((f) => f.type.startsWith("image/"));
      if (fileArray.length === 0) {
        throw new Error("Please select image files (JPG, PNG, WebP).");
      }
      setIsUploading(true);
      setDriveError(null);
      const savedList: UploadedSitePhoto[] = [];
      try {
        for (const file of fileArray) {
          const payload = await prepareUploadPayload(file);
          const res = await fetch("/api/site-media/upload", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...payload,
              source: "upload",
            }),
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err?.message || `Failed to upload ${file.name}`);
          }
          const saved: UploadedSitePhoto = await res.json();
          savedList.push(saved);
        }
        if (savedList.length > 0) {
          setUploadedPhotos((prev) => {
            const existingIds = new Set(savedList.map((s) => s.id));
            return [...savedList, ...prev.filter((p) => !existingIds.has(p.id))];
          });
          invalidateStoryCaches();
        }
        return savedList;
      } finally {
        setIsUploading(false);
      }
    },
    [invalidateStoryCaches]
  );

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
          invalidateStoryCaches();
        }
        return imported;
      } finally {
        setIsUploading(false);
      }
    },
    [invalidateStoryCaches]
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
        driveSyncProgress,
        driveError,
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
        uploadLocalPhotos,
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
