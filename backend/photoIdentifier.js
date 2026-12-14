import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import {
  UPLOADS_DIR,
  detectImageSignature,
  readSiteMediaState,
  writeSiteMediaState,
} from "./siteMedia.js";
import {
  fetchVpsManifest,
  isVpsConfigured,
  pushMetadataToVps,
  pushSlotsToVps,
} from "./vpsMedia.js";

const VALID_CATEGORIES = new Set([
  "Kashmir",
  "Sikkim",
  "Himalayas",
  "Temples & Heritage",
  "India Highlights",
]);

const VALID_SLOTS = new Set([
  "heroTemple",
  "destKerala",
  "destLadakh",
  "destRajasthan",
  "destVaranasi",
  "destGoa",
  "destHimalaya",
  "destTemple",
  "heritageHampi",
  "foodThali",
  "foodChaat",
  "destFood",
  "newsletterBg",
]);

const SLOT_METADATA = {
  heroTemple: { preferredOrientation: "landscape" },
  destHimalaya: { preferredOrientation: "landscape" },
  newsletterBg: { preferredOrientation: "landscape" },
};

const PHOTO_ANALYSIS_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      index: {
        type: Type.INTEGER,
        description: "Zero-based index matching the [Photo N] label in the prompt.",
      },
      title: {
        type: Type.STRING,
        description:
          "Accurate, concise 3 to 7 word Indian travel title describing what is visible in the photo.",
      },
      category: {
        type: Type.STRING,
        description:
          "Exactly one of: Kashmir, Sikkim, Himalayas, Temples & Heritage, India Highlights.",
      },
      location: {
        type: Type.STRING,
        description:
          "Concise Indian state or place name (e.g. Srinagar, Jammu & Kashmir; Rumtek, Sikkim; Tamil Nadu; Across India).",
      },
      summary: {
        type: Type.STRING,
        description:
          "One short vivid travel sentence describing the actual scene shown in the photo.",
      },
      matchedSlotKey: {
        type: Type.STRING,
        description:
          "Exact matching website slot key (heroTemple, destKerala, destLadakh, destRajasthan, destVaranasi, destGoa, destHimalaya, destTemple, heritageHampi, foodThali, foodChaat, destFood, newsletterBg) or 'none' if it does not strictly match any slot.",
      },
    },
    required: ["index", "title", "category", "location", "summary", "matchedSlotKey"],
  },
};

const SYSTEM_PROMPT = `You are an expert Indian travel photo curator for Paryatanam Bharati.
Examine each numbered travel photo carefully and identify what is genuinely depicted.

Rules:
1. title: Concise, authentic 3-7 word title describing the exact landmark, garden, monastery, temple, mountain peak, beach, city view, or travel moment shown. Never fabricate famous monuments that are not clearly visible.
2. category: Must be EXACTLY one of:
   - "Kashmir" (tulip gardens, Dal Lake, Srinagar hills, Mughal gardens, shikaras)
   - "Sikkim" (Buddhist monasteries, Tibetan gables, prayer flags, East Sikkim mountain shrines, bamboo forest trails)
   - "Himalayas" (snow-capped mountain peaks, aerial mountain ranges, alpine/hill blossoms)
   - "Temples & Heritage" (Dravidian gopurams, temple mandapams, carved stone pillars/ruins, wooden temple chariots, shrines, forts, palaces, heritage monuments, goshala cows)
   - "India Highlights" (any other scenic Indian travel, lake, coast, garden, family, or nature photo)
3. location: Realistic Indian place/state matching the scene.
4. summary: 1 crisp sentence describing the real visual details in the photo.
5. matchedSlotKey: Be STRICT. Return "none" unless the photo genuinely depicts that specific slot:
   - "heroTemple": grand ornate Hindu temple, gopuram, or iconic Indian heritage monument panorama
   - "destKerala": Kerala backwaters, houseboats, palm canals (NEVER mountains or temples)
   - "destLadakh": high-altitude Pangong lake, Ladakh pass, or Himalayan Buddhist monastery vista
   - "destRajasthan": Rajasthani palace, fort, Hawa Mahal, or desert architecture
   - "destVaranasi": Varanasi Ganga ghats, riverfront steps, or Ganga aarti
   - "destGoa": tropical coastline or sandy beach
   - "destHimalaya": snow-capped Himalayan mountain peaks, pine ridge vista, or alpine valley
   - "destTemple": South Indian Dravidian temple gopuram, painted mandapam, or temple chariot
   - "heritageHampi": ancient carved stone ruins, monolithic granite colonnades, or Hampi boulder temple architecture
   - "foodThali": South Indian banana-leaf or traditional thali meal
   - "foodChaat": Indian street chaat / snacks
   - "destFood": Indian culinary or street food scene
   - "newsletterBg": wide scenic mountain, lake, or golden-hour panorama
   - "none": for portraits, close-up flowers, or photos that don't clearly match a specific card above.`;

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

export function needsPhotoIdentification(photo) {
  if (!photo) return false;
  if (!photo.aiCategory || !photo.identifiedTitle) return true;
  const name = String(photo.name || "");
  return (
    /^India Travel Moment/i.test(name) ||
    /^Google-Photo-\d+/i.test(name) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(name)
  );
}

function downscaleForVision(buffer, mimeType) {
  if (!buffer || buffer.length < 350_000) {
    return Promise.resolve({ buffer, mimeType });
  }
  return new Promise((resolve) => {
    const proc = execFile(
      "convert",
      ["-", "-auto-orient", "-resize", "960x960>", "-quality", "80", "jpeg:-"],
      { encoding: "buffer", maxBuffer: 32 * 1024 * 1024, timeout: 12000 },
      (err, stdout) => {
        if (!err && stdout && stdout.length > 2048) {
          resolve({ buffer: stdout, mimeType: "image/jpeg" });
        } else {
          resolve({ buffer, mimeType });
        }
      }
    );
    proc.stdin?.on("error", () => {});
    proc.stdin?.end(buffer);
  });
}

async function loadPhotoBuffer(photo) {
  let raw = null;
  if (photo?.url?.startsWith("/uploads/site-photos/")) {
    const fname = path.basename(photo.url);
    const fullPath = path.resolve(UPLOADS_DIR, fname);
    if (fullPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(fullPath)) {
      const buffer = fs.readFileSync(fullPath);
      const mimeType = detectImageSignature(buffer) || photo.mimeType || "image/jpeg";
      raw = { buffer, mimeType };
    }
  } else if (photo?.url && (photo.url.startsWith("https://") || photo.url.startsWith("http://"))) {
    const res = await fetch(photo.url, { signal: AbortSignal.timeout(12000) });
    if (res.ok) {
      const buffer = Buffer.from(await res.arrayBuffer());
      const mimeType = detectImageSignature(buffer) || photo.mimeType || "image/jpeg";
      raw = { buffer, mimeType };
    }
  }
  if (!raw) return null;
  return downscaleForVision(raw.buffer, raw.mimeType);
}

function buildBatches(loadedItems, maxBatchBytes = 6 * 1024 * 1024, maxBatchItems = 10) {
  const batches = [];
  let current = [];
  let currentBytes = 0;

  for (const item of loadedItems) {
    const size = item.buffer.length;
    if (
      current.length > 0 &&
      (current.length >= maxBatchItems || currentBytes + size > maxBatchBytes)
    ) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(item);
    currentBytes += size;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

async function analyzeBatch(ai, batch, attempt = 0) {
  const parts = [];
  batch.forEach((entry, idx) => {
    parts.push({
      text: `[Photo ${idx}] filename="${entry.photo.name}" dimensions=${entry.photo.width || 0}x${entry.photo.height || 0}`,
    });
    parts.push({
      inlineData: {
        mimeType: entry.mimeType,
        data: entry.buffer.toString("base64"),
      },
    });
  });

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: { parts },
      config: {
        systemInstruction: SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseSchema: PHOTO_ANALYSIS_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const parsed = JSON.parse((response.text ?? "[]").trim());
    if (!Array.isArray(parsed)) {
      throw new Error("Expected array response from Gemini");
    }
    return parsed;
  } catch (err) {
    const msg = String(err?.message || err);
    const isQuotaError =
      msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("quota");
    if (attempt < 2 && (isQuotaError || msg.includes("503"))) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      return analyzeBatch(ai, batch, attempt + 1);
    }
    if (batch.length > 1 && !isQuotaError) {
      // Split non-quota failing batch into individual items for isolation
      const results = [];
      for (let i = 0; i < batch.length; i++) {
        try {
          const single = await analyzeBatch(ai, [batch[i]], 0);
          if (single[0]) {
            results.push({ ...single[0], index: i });
          }
        } catch {
          // leave untagged if single item fails
        }
      }
      return results;
    }
    throw err;
  }
}

export function buildAutoSlotsFromPhotos(photos = [], existingSlots = {}) {
  const nextSlots = { ...existingSlots };
  const liveUrls = new Set(photos.map((p) => p.url).filter(Boolean));

  // Clear stale slots referencing vanished URLs
  for (const [key, slot] of Object.entries(nextSlots)) {
    if (slot?.publicUrl && !liveUrls.has(slot.publicUrl)) {
      delete nextSlots[key];
    }
  }

  const usedUrls = new Set(
    Object.values(nextSlots)
      .map((s) => s?.publicUrl)
      .filter(Boolean)
  );

  for (const slotKey of VALID_SLOTS) {
    if (nextSlots[slotKey]?.publicUrl) continue;
    const pref = SLOT_METADATA[slotKey]?.preferredOrientation;

    const candidates = photos
      .filter((p) => {
        if (!p?.url || usedUrls.has(p.url)) return false;
        if (p.matchedSlotKey !== slotKey) return false;
        if (pref && p.orientation && p.orientation !== pref) return false;
        return true;
      })
      .sort((a, b) => (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0));

    const best = candidates[0];
    if (best) {
      usedUrls.add(best.url);
      nextSlots[slotKey] = {
        uploadId: best.id,
        driveFileId: best.driveFileId,
        publicUrl: best.url,
        name: best.identifiedTitle || best.name,
        width: best.width || 0,
        height: best.height || 0,
        megapixels: best.megapixels || 0,
      };
    }
  }

  return nextSlots;
}

export async function identifyAllSitePhotos({ force = false, limit = 32, offset = 0 } = {}) {
  const ai = getGeminiClient();
  const vpsActive = isVpsConfigured();

  const state = vpsActive
    ? await fetchVpsManifest({ bypassCache: true })
    : readSiteMediaState();

  const eligible = (state.uploadedPhotos || []).filter((p) =>
    force ? true : needsPhotoIdentification(p)
  );
  const targets = eligible.slice(offset, offset + limit);

  if (targets.length === 0) {
    const slotAssignments = buildAutoSlotsFromPhotos(state.uploadedPhotos, state.slotAssignments);
    if (!vpsActive) {
      writeSiteMediaState({ ...state, slotAssignments });
    } else {
      await pushSlotsToVps(slotAssignments);
    }
    return {
      identified: 0,
      total: state.uploadedPhotos.length,
      uploadedPhotos: state.uploadedPhotos,
      slotAssignments,
    };
  }

  const loaded = [];
  for (const photo of targets) {
    try {
      const data = await loadPhotoBuffer(photo);
      if (data) {
        loaded.push({ photo, ...data });
      }
    } catch {
      // skip unreadable image
    }
  }

  const batches = buildBatches(loaded);
  const updatesById = new Map();
  let identifiedCount = 0;
  let lastBatchError = null;

  const workerCount = 3;
  let cursor = 0;

  const worker = async () => {
    while (cursor < batches.length) {
      const batch = batches[cursor++];
      if (!batch) continue;
      try {
        const results = await analyzeBatch(ai, batch);
        for (const resItem of results) {
          const entry = batch[resItem.index];
          if (!entry) continue;
          const orig = entry.photo;
          const ext = path.extname(orig.url || orig.name || ".jpg") || ".jpg";
          const cleanTitle = String(resItem.title || "").trim().slice(0, 90);
          if (!cleanTitle) continue;
          const category = VALID_CATEGORIES.has(resItem.category)
            ? resItem.category
            : "India Highlights";
          const matchedSlotKey = VALID_SLOTS.has(resItem.matchedSlotKey)
            ? resItem.matchedSlotKey
            : undefined;

          updatesById.set(orig.id, {
            id: orig.id,
            contentHash: orig.contentHash,
            name: `${cleanTitle}${ext}`,
            identifiedTitle: cleanTitle,
            aiCategory: category,
            aiLocation: String(resItem.location || "India").trim().slice(0, 80),
            aiSummary: String(resItem.summary || "").trim().slice(0, 220),
            matchedSlotKey,
          });
          identifiedCount++;
        }
      } catch (err) {
        lastBatchError = err;
        console.warn("[PhotoIdentifier] Batch skipped:", err?.message || err);
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  if (identifiedCount === 0 && lastBatchError) {
    throw new Error(
      String(lastBatchError?.message || "Gemini vision quota or request error while identifying photos.")
    );
  }

  const updatedPhotos = (state.uploadedPhotos || []).map((p) => {
    const patch = updatesById.get(p.id);
    return patch ? { ...p, ...patch } : p;
  });

  const nextSlots = buildAutoSlotsFromPhotos(updatedPhotos, state.slotAssignments || {});

  if (vpsActive) {
    if (updatesById.size > 0) {
      await pushMetadataToVps(Array.from(updatesById.values()));
    }
    await pushSlotsToVps(nextSlots);
  } else {
    writeSiteMediaState({
      uploadedPhotos: updatedPhotos,
      slotAssignments: nextSlots,
    });
  }

  return {
    identified: identifiedCount,
    total: updatedPhotos.length,
    uploadedPhotos: updatedPhotos,
    slotAssignments: nextSlots,
  };
}
