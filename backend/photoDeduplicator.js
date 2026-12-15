import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { buildAutoSlotsFromPhotos } from "./photoIdentifier.js";
import {
  MEDIA_SEED_FILE,
  WEB_UPLOADS_DIR,
  detectImageSignature,
  readSiteMediaState,
  resolveLocalMediaFilePath,
  writeSiteMediaState,
} from "./siteMedia.js";
import {
  deleteUploadFromVps,
  fetchVpsManifest,
  invalidateVpsManifestCache,
  isVpsConfigured,
  pushSlotsToVps,
} from "./vpsMedia.js";

const SCENE_CLUSTER_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      sceneLabel: {
        type: Type.STRING,
        description:
          "Concise 3 to 6 word label describing the shared subject or scene (e.g. 'Purple Cineraria Flower Close-ups', 'Adiyogi Shiva Statue', 'Shore Temple & Stone Rathas').",
      },
      reason: {
        type: Type.STRING,
        description:
          "Either 'burst-near-identical' (burst shots or slight crops of the same frame) or 'repetitive-scene-series' (multiple similar close-ups or angles of the exact same flower bed, animal, or monument).",
      },
      photoIndices: {
        type: Type.ARRAY,
        items: { type: Type.INTEGER },
        description:
          "Zero-based [Photo N] indices from this batch belonging to the same duplicate/repetitive group. Must have at least 2 distinct indices.",
      },
      recommendedKeepCount: {
        type: Type.INTEGER,
        description:
          "Number of best distinct photos to keep from this group: 1 for burst shots or repetitive flower close-ups; 2 ONLY if two genuinely different architectural angles are worth keeping.",
      },
    },
    required: ["sceneLabel", "reason", "photoIndices", "recommendedKeepCount"],
  },
};

const DEDUP_SYSTEM_PROMPT = `You are a senior photography editor curating an Indian travel archive to eliminate duplicates, burst shots, and repetitive close-ups.

Inspect the numbered photos carefully and group ONLY photos that belong to the same duplicate or repetitive series:
1. Burst / Near-Identical Shots ('burst-near-identical'):
   - Photos taken seconds apart of the exact same framing, pose, flower cluster, building, or aerial ridge.
   - Recommend keeping 1 best shot (recommendedKeepCount: 1).
2. Repetitive Flower, Animal, or Landmark Series ('repetitive-scene-series'):
   - Multiple close-ups of the same flower variety or garden patch (e.g. several pink petunia, yellow bloom, or purple cineraria flower shots).
   - Multiple similar shots of the exact same monument, statue (e.g. Adiyogi portrait vs landscape), shrine, monastery courtyard, stone ratha, or sacred cow from slightly different angles.
   - Recommend keeping 1 for tight/similar close-ups, or 2 if 2 distinct strong compositions exist.

CRITICAL RULES:
- Never group genuinely different places, different monuments, or distinct family travel moments just because they share a region.
- Each photo index may appear in at most ONE group.
- Only return groups with at least 2 photos.`;

function getGeminiClient() {
  const apiKey = String(process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in server environment.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function loadRawPhotoBuffer(photo) {
  if (photo?.url?.startsWith("/uploads/site-photos/")) {
    const fullPath = resolveLocalMediaFilePath(photo.url);
    if (fullPath && fs.existsSync(fullPath)) {
      const buffer = fs.readFileSync(fullPath);
      const mimeType = detectImageSignature(buffer) || photo.mimeType || "image/jpeg";
      return { buffer, mimeType, filePath: fullPath };
    }
  } else if (photo?.url && (photo.url.startsWith("https://") || photo.url.startsWith("http://"))) {
    const res = await fetch(photo.url, { signal: AbortSignal.timeout(12000) });
    if (res.ok) {
      const buffer = Buffer.from(await res.arrayBuffer());
      const mimeType = detectImageSignature(buffer) || photo.mimeType || "image/jpeg";
      return { buffer, mimeType, filePath: null };
    }
  }
  return null;
}

function computeDHashFromFileOrBuffer(raw) {
  return new Promise((resolve) => {
    const isJpeg = raw.mimeType === "image/jpeg";
    const decodeHint = isJpeg ? ["-define", "jpeg:size=256x256"] : [];
    const inputArg = raw.filePath || "-";
    const args = [
      ...decodeHint,
      inputArg,
      "-auto-orient",
      "-colorspace",
      "Gray",
      "-resize",
      "9x8!",
      "-depth",
      "8",
      "gray:-",
    ];

    const proc = execFile(
      "convert",
      args,
      { encoding: "buffer", maxBuffer: 65536, timeout: 10000 },
      (err, stdout) => {
        if (err || !stdout || stdout.length < 72) {
          resolve(null);
          return;
        }
        let hash = 0n;
        let bit = 0n;
        for (let row = 0; row < 8; row++) {
          const rowStart = row * 9;
          for (let col = 0; col < 8; col++) {
            if (stdout[rowStart + col] > stdout[rowStart + col + 1]) {
              hash |= 1n << bit;
            }
            bit++;
          }
        }
        resolve(hash);
      }
    );

    if (!raw.filePath) {
      proc.stdin?.on("error", () => {});
      proc.stdin?.end(raw.buffer);
    }
  });
}

function makeCompactThumbnail(raw) {
  return new Promise((resolve) => {
    const isJpeg = raw.mimeType === "image/jpeg";
    const decodeHint = isJpeg ? ["-define", "jpeg:size=640x640"] : [];
    const inputArg = raw.filePath || "-";
    const args = [
      ...decodeHint,
      inputArg,
      "-auto-orient",
      "-resize",
      "320x320>",
      "-quality",
      "65",
      "jpeg:-",
    ];

    const proc = execFile(
      "convert",
      args,
      { encoding: "buffer", maxBuffer: 4 * 1024 * 1024, timeout: 10000 },
      (err, stdout) => {
        if (!err && stdout && stdout.length > 512) {
          resolve({ buffer: stdout, mimeType: "image/jpeg" });
        } else {
          resolve({ buffer: raw.buffer, mimeType: raw.mimeType || "image/jpeg" });
        }
      }
    );

    if (!raw.filePath) {
      proc.stdin?.on("error", () => {});
      proc.stdin?.end(raw.buffer);
    }
  });
}

function hammingDistance64(a, b) {
  let x = a ^ b;
  let dist = 0;
  while (x > 0n) {
    dist += Number(x & 1n);
    x >>= 1n;
  }
  return dist;
}

function isLandscapePhoto(p) {
  if ((p.width || 0) > 0 && (p.height || 0) > 0) {
    return p.width > p.height;
  }
  return p.orientation === "landscape";
}

function compareKeepPriority(a, b, assignedIds) {
  const aHigh = Math.max(a.width || 0, a.height || 0) >= 1200 ? 1 : 0;
  const bHigh = Math.max(b.width || 0, b.height || 0) >= 1200 ? 1 : 0;
  if (aHigh !== bHigh) return bHigh - aHigh;

  const aLand = isLandscapePhoto(a) ? 1 : 0;
  const bLand = isLandscapePhoto(b) ? 1 : 0;
  if (aLand !== bLand) return bLand - aLand;

  const pixDiff = (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0);
  if (pixDiff !== 0) return pixDiff;

  const sizeDiff = (b.sizeBytes || 0) - (a.sizeBytes || 0);
  if (sizeDiff !== 0) return sizeDiff;

  const aAssigned = assignedIds.has(a.id) ? 1 : 0;
  const bAssigned = assignedIds.has(b.id) ? 1 : 0;
  if (aAssigned !== bAssigned) return bAssigned - aAssigned;

  return String(a.id).localeCompare(String(b.id));
}

function serializePhotoSummary(photo, assignedSlotsById) {
  return {
    id: photo.id,
    url: photo.url,
    name: photo.identifiedTitle || photo.name,
    identifiedTitle: photo.identifiedTitle || undefined,
    aiCategory: photo.aiCategory || undefined,
    aiLocation: photo.aiLocation || undefined,
    width: photo.width || 0,
    height: photo.height || 0,
    megapixels: photo.megapixels || 0,
    sizeBytes: photo.sizeBytes || 0,
    orientation: photo.orientation || (isLandscapePhoto(photo) ? "landscape" : "portrait"),
    resolutionTier: photo.resolutionTier || "Standard",
    matchedSlotKey: photo.matchedSlotKey || undefined,
    activeSlotKeys: assignedSlotsById.get(photo.id) || [],
  };
}

async function analyzeSceneGroupBatch(ai, entries, attempt = 0) {
  if (entries.length < 2) return [];
  const parts = [];
  entries.forEach((entry, idx) => {
    const p = entry.photo;
    parts.push({
      text: `[Photo ${idx}] title="${p.identifiedTitle || p.name}" category="${p.aiCategory || "India"}" location="${p.aiLocation || "India"}" size=${p.width || 0}x${p.height || 0} orientation=${p.orientation || "unknown"}`,
    });
    parts.push({
      inlineData: {
        mimeType: entry.thumb.mimeType,
        data: entry.thumb.buffer.toString("base64"),
      },
    });
  });

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: { parts },
      config: {
        systemInstruction: DEDUP_SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseSchema: SCENE_CLUSTER_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const parsed = JSON.parse((response.text ?? "[]").trim());
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    const msg = String(err?.message || err);
    const isTransient =
      msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("503");
    if (attempt < 2 && isTransient) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      return analyzeSceneGroupBatch(ai, entries, attempt + 1);
    }
    throw err;
  }
}

function buildVisualBatches(items) {
  // Group photos into focused visual comparison batches so flowers, Kashmir, Himalayas,
  // Sikkim, and Temples are compared visually without huge single-request payloads.
  const isFloral = (p) =>
    /flower|floral|blossom|tulip|petunia|cineraria|mimulus|bloom|garden/i.test(
      `${p.identifiedTitle || ""} ${p.name || ""} ${p.aiSummary || ""}`
    );

  const floralGroup = [];
  const templeGroup = [];
  const sikkimGroup = [];
  const scenicGroup = [];

  for (const item of items) {
    const p = item.photo;
    if (isFloral(p)) {
      floralGroup.push(item);
    } else if (p.aiCategory === "Sikkim") {
      sikkimGroup.push(item);
    } else if (p.aiCategory === "Temples & Heritage") {
      templeGroup.push(item);
    } else {
      scenicGroup.push(item);
    }
  }

  const chunk = (arr, maxSize = 40) => {
    const sorted = [...arr].sort((a, b) =>
      String(a.photo.identifiedTitle || a.photo.name || "").localeCompare(
        String(b.photo.identifiedTitle || b.photo.name || "")
      )
    );
    const res = [];
    for (let i = 0; i < sorted.length; i += maxSize) {
      const slice = sorted.slice(i, i + maxSize);
      if (slice.length >= 2) res.push(slice);
    }
    return res;
  };

  return [
    ...chunk(floralGroup, 40),
    ...chunk(templeGroup, 40),
    ...chunk(sikkimGroup, 40),
    ...chunk(scenicGroup, 40),
  ];
}

export async function scanDuplicateClusters({ maxPerScene = 2 } = {}) {
  const clampedMaxPerScene = Math.max(1, Math.min(2, Number(maxPerScene) || 2));
  const vpsActive = isVpsConfigured();
  const state = vpsActive
    ? await fetchVpsManifest({ bypassCache: true })
    : readSiteMediaState();

  const photos = Array.isArray(state.uploadedPhotos) ? state.uploadedPhotos : [];
  if (photos.length < 2) {
    return {
      totalPhotos: photos.length,
      duplicateCount: 0,
      keptAfterTrimCount: photos.length,
      clusters: [],
      aiError: null,
    };
  }

  const assignedIds = new Set();
  const assignedSlotsById = new Map();
  for (const [slotKey, assigned] of Object.entries(state.slotAssignments || {})) {
    const matchPhoto =
      photos.find((p) => p.id === assigned?.uploadId) ||
      photos.find((p) => p.url && p.url === assigned?.publicUrl);
    if (matchPhoto) {
      assignedIds.add(matchPhoto.id);
      const list = assignedSlotsById.get(matchPhoto.id) || [];
      list.push(slotKey);
      assignedSlotsById.set(matchPhoto.id, list);
    }
  }

  // Load buffers, compute dHash + compact 320px thumbnails concurrently
  const prepared = new Array(photos.length);
  let cursor = 0;
  const prepWorkers = Array.from({ length: 6 }, async () => {
    while (cursor < photos.length) {
      const idx = cursor++;
      const photo = photos[idx];
      try {
        const raw = await loadRawPhotoBuffer(photo);
        if (!raw) continue;
        const [dHash, thumb] = await Promise.all([
          computeDHashFromFileOrBuffer(raw),
          makeCompactThumbnail(raw),
        ]);
        prepared[idx] = { photo, idx, dHash, thumb };
      } catch {
        // skip unreachable image
      }
    }
  });
  await Promise.all(prepWorkers);
  const validItems = prepared.filter(Boolean);

  // Union-Find over validItems array indices
  const parent = validItems.map((_, i) => i);
  const find = (x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const clusterMetaByRoot = new Map();
  const markMeta = (idx, reason, sceneLabel, keepCap) => {
    const root = find(idx);
    const prev = clusterMetaByRoot.get(root);
    if (!prev) {
      clusterMetaByRoot.set(root, { reason, sceneLabel, keepCap });
      return;
    }
    clusterMetaByRoot.set(root, {
      reason: prev.reason === "near-identical" || reason === "near-identical" ? "near-identical" : "same-scene",
      sceneLabel: prev.sceneLabel || sceneLabel,
      keepCap: Math.min(prev.keepCap, keepCap),
    });
  };

  // Pass 1: Local perceptual dHash matching (Hamming distance <= 12) + exact AI title match
  for (let i = 0; i < validItems.length; i++) {
    for (let j = i + 1; j < validItems.length; j++) {
      const a = validItems[i];
      const b = validItems[j];
      const dist =
        a.dHash !== null && b.dHash !== null ? hammingDistance64(a.dHash, b.dHash) : 99;
      const aTitle = String(a.photo.identifiedTitle || "").trim().toLowerCase();
      const bTitle = String(b.photo.identifiedTitle || "").trim().toLowerCase();
      const exactSameTitle = aTitle.length > 6 && aTitle === bTitle;

      if (dist <= 12 || exactSameTitle) {
        const ra = find(i);
        const rb = find(j);
        union(i, j);
        const label =
          a.photo.identifiedTitle || b.photo.identifiedTitle || "Burst / Near-Identical Pair";
        const prevA = clusterMetaByRoot.get(ra);
        const prevB = clusterMetaByRoot.get(rb);
        const mergedRoot = find(i);
        clusterMetaByRoot.set(mergedRoot, {
          reason: "near-identical",
          sceneLabel: prevA?.sceneLabel || prevB?.sceneLabel || label,
          keepCap: 1,
        });
      }
    }
  }

  // Pass 2: Gemini vision scene clustering for repetitive flower beds & landmark angles
  let aiError = null;
  const aiBatches = buildVisualBatches(validItems);
  const indexLookupByPhotoId = new Map(validItems.map((item, arrIdx) => [item.photo.id, arrIdx]));

  try {
    const ai = getGeminiClient();
    for (const batch of aiBatches) {
      const groups = await analyzeSceneGroupBatch(ai, batch);
      for (const group of groups) {
        const rawIndices = Array.isArray(group?.photoIndices) ? group.photoIndices : [];
        const uniqueArrIndices = Array.from(
          new Set(
            rawIndices
              .map((n) => batch[n])
              .filter(Boolean)
              .map((item) => indexLookupByPhotoId.get(item.photo.id))
              .filter((idx) => typeof idx === "number")
          )
        );
        if (uniqueArrIndices.length < 2) continue;

        const isBurst = group?.reason === "burst-near-identical";
        const rawCap = Number(group?.recommendedKeepCount) || (isBurst ? 1 : clampedMaxPerScene);
        const keepCap = Math.max(1, Math.min(clampedMaxPerScene, isBurst ? 1 : rawCap));
        const reason = isBurst ? "near-identical" : "same-scene";
        const sceneLabel = String(group?.sceneLabel || "Similar Scene Group").trim().slice(0, 80);

        const baseIdx = uniqueArrIndices[0];
        for (let k = 1; k < uniqueArrIndices.length; k++) {
          const prevMeta = clusterMetaByRoot.get(find(baseIdx));
          const otherMeta = clusterMetaByRoot.get(find(uniqueArrIndices[k]));
          union(baseIdx, uniqueArrIndices[k]);
          const newRoot = find(baseIdx);
          const mergedCap = Math.min(
            keepCap,
            prevMeta?.keepCap ?? keepCap,
            otherMeta?.keepCap ?? keepCap
          );
          const mergedReason =
            prevMeta?.reason === "near-identical" ||
            otherMeta?.reason === "near-identical" ||
            reason === "near-identical"
              ? "near-identical"
              : "same-scene";
          clusterMetaByRoot.set(newRoot, {
            reason: mergedReason,
            sceneLabel: prevMeta?.sceneLabel || sceneLabel,
            keepCap: mergedCap,
          });
        }
        markMeta(baseIdx, reason, sceneLabel, keepCap);
      }
    }
  } catch (err) {
    aiError = err?.message || "Gemini vision scene clustering failed; showing perceptual hash matches.";
  }

  // Group union-find components into ranked clusters
  const components = new Map();
  for (let i = 0; i < validItems.length; i++) {
    const root = find(i);
    const list = components.get(root) || [];
    list.push(validItems[i].photo);
    components.set(root, list);
  }

  const clusters = [];
  let clusterNum = 0;

  for (const [root, memberPhotos] of components.entries()) {
    if (memberPhotos.length < 2) continue;
    const meta = clusterMetaByRoot.get(root) || {
      reason: "near-identical",
      sceneLabel: memberPhotos[0].identifiedTitle || "Near-Identical Scene",
      keepCap: 1,
    };

    const sorted = [...memberPhotos].sort((a, b) => compareKeepPriority(a, b, assignedIds));
    const keepCount = Math.max(1, Math.min(meta.keepCap, sorted.length - 1));
    const keepers = sorted.slice(0, keepCount);
    const duplicates = sorted.slice(keepCount);
    if (duplicates.length === 0) continue;

    clusterNum++;
    clusters.push({
      clusterId: `cluster-${clusterNum}`,
      reason: meta.reason,
      sceneLabel: meta.sceneLabel,
      keepers: keepers.map((p) => serializePhotoSummary(p, assignedSlotsById)),
      duplicates: duplicates.map((p) => serializePhotoSummary(p, assignedSlotsById)),
    });
  }

  clusters.sort((a, b) => b.duplicates.length - a.duplicates.length);
  const duplicateCount = clusters.reduce((sum, c) => sum + c.duplicates.length, 0);

  return {
    totalPhotos: photos.length,
    duplicateCount,
    keptAfterTrimCount: Math.max(0, photos.length - duplicateCount),
    clusters,
    aiError,
  };
}

function transferSlotsBeforeDelete(photos, removeSet, slotAssignments, slotTransfers = {}) {
  const remainingPhotos = photos.filter((p) => !removeSet.has(p.id));
  const remainingById = new Map(remainingPhotos.map((p) => [p.id, p]));
  const removedById = new Map(photos.filter((p) => removeSet.has(p.id)).map((p) => [p.id, p]));
  const nextSlots = { ...(slotAssignments || {}) };

  const assignedIds = new Set();
  for (const [slotKey, assigned] of Object.entries(nextSlots)) {
    if (!assigned) continue;
    const matchPhoto =
      photos.find((p) => p.id === assigned.uploadId) ||
      photos.find((p) => p.url && p.url === assigned.publicUrl);

    if (!matchPhoto) continue;
    if (!removeSet.has(matchPhoto.id)) {
      assignedIds.add(matchPhoto.id);
      continue;
    }

    // Slot points to a photo being removed -> transfer to specified keeper or best fallback
    const explicitKeeperId = slotTransfers[matchPhoto.id];
    let replacement = explicitKeeperId ? remainingById.get(explicitKeeperId) : null;

    if (!replacement) {
      const removed = removedById.get(matchPhoto.id) || matchPhoto;
      replacement =
        remainingPhotos
          .filter(
            (p) =>
              !assignedIds.has(p.id) &&
              ((removed.matchedSlotKey && p.matchedSlotKey === removed.matchedSlotKey) ||
                (removed.aiCategory && p.aiCategory === removed.aiCategory))
          )
          .sort((a, b) => compareKeepPriority(a, b, assignedIds))[0] ||
        remainingPhotos
          .filter((p) => !assignedIds.has(p.id))
          .sort((a, b) => compareKeepPriority(a, b, assignedIds))[0];
    }

    if (replacement) {
      assignedIds.add(replacement.id);
      nextSlots[slotKey] = {
        uploadId: replacement.id,
        driveFileId: replacement.driveFileId,
        publicUrl: replacement.url,
        name: replacement.identifiedTitle || replacement.name,
        width: replacement.width || 0,
        height: replacement.height || 0,
        megapixels: replacement.megapixels || 0,
      };
    } else {
      delete nextSlots[slotKey];
    }
  }

  const finalSlots = buildAutoSlotsFromPhotos(remainingPhotos, nextSlots);
  return { remainingPhotos, finalSlots };
}

export async function removeDuplicatePhotos({ removeIds = [], slotTransfers = {} } = {}) {
  const cleanIds = Array.from(
    new Set(
      (Array.isArray(removeIds) ? removeIds : [])
        .map((id) => String(id || "").trim())
        .filter(Boolean)
    )
  );
  if (cleanIds.length === 0) {
    throw new Error("Select at least one duplicate photo ID to remove.");
  }

  const removeSet = new Set(cleanIds);
  const vpsActive = isVpsConfigured();

  if (vpsActive) {
    const vpsState = await fetchVpsManifest({ bypassCache: true });
    const existingIds = new Set((vpsState.uploadedPhotos || []).map((p) => p.id));
    const validIds = cleanIds.filter((id) => existingIds.has(id));
    if (validIds.length === 0) {
      return {
        removedCount: 0,
        remainingCount: (vpsState.uploadedPhotos || []).length,
        state: {
          ...vpsState,
          storageMode: "vps-connected",
        },
      };
    }

    const { finalSlots } = transferSlotsBeforeDelete(
      vpsState.uploadedPhotos || [],
      new Set(validIds),
      vpsState.slotAssignments,
      slotTransfers
    );

    let cursor = 0;
    const workers = Array.from({ length: 4 }, async () => {
      while (cursor < validIds.length) {
        const id = validIds[cursor++];
        if (!id) continue;
        await deleteUploadFromVps(id);
      }
    });
    await Promise.all(workers);

    await pushSlotsToVps(finalSlots);
    invalidateVpsManifestCache();
    const refreshed = await fetchVpsManifest({ bypassCache: true });
    return {
      removedCount: validIds.length,
      remainingCount: (refreshed.uploadedPhotos || []).length,
      state: {
        ...refreshed,
        storageMode: "vps-connected",
      },
    };
  }

  const state = readSiteMediaState();
  const targets = state.uploadedPhotos.filter((p) => removeSet.has(p.id));
  if (targets.length === 0) {
    return {
      removedCount: 0,
      remainingCount: state.uploadedPhotos.length,
      state: {
        ...state,
        storageMode: "local-fallback",
      },
    };
  }

  const { remainingPhotos, finalSlots } = transferSlotsBeforeDelete(
    state.uploadedPhotos,
    new Set(targets.map((t) => t.id)),
    state.slotAssignments,
    slotTransfers
  );

  for (const target of targets) {
    if (target?.url?.startsWith("/uploads/site-photos/")) {
      const filePath = resolveLocalMediaFilePath(target.url);
      if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }
    const safeWebBase = String(target?.id || "").replace(/[^A-Za-z0-9_-]/g, "");
    if (safeWebBase) {
      const webPath = path.resolve(WEB_UPLOADS_DIR, `${safeWebBase}.webp`);
      if (webPath.startsWith(WEB_UPLOADS_DIR + path.sep) && fs.existsSync(webPath)) {
        try {
          fs.unlinkSync(webPath);
        } catch {
          // ignore
        }
      }
    }
  }

  let seedIds = new Set();
  try {
    if (fs.existsSync(MEDIA_SEED_FILE)) {
      const parsedSeed = JSON.parse(fs.readFileSync(MEDIA_SEED_FILE, "utf8"));
      seedIds = new Set((parsedSeed.uploadedPhotos || []).map((p) => p?.id).filter(Boolean));
    }
  } catch {
    // ignore seed read failure
  }
  const deletedSeedIds = Array.isArray(state.deletedSeedIds) ? [...state.deletedSeedIds] : [];
  for (const target of targets) {
    if (target?.id && seedIds.has(target.id) && !deletedSeedIds.includes(target.id)) {
      deletedSeedIds.push(target.id);
    }
  }

  const nextState = {
    uploadedPhotos: remainingPhotos,
    slotAssignments: finalSlots,
    deletedSeedIds,
  };
  writeSiteMediaState(nextState);

  return {
    removedCount: targets.length,
    remainingCount: remainingPhotos.length,
    state: {
      ...nextState,
      storageMode: "local-fallback",
    },
  };
}
