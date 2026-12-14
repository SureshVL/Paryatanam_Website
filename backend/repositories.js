import { supabase } from "./supabase.js";
import { mockData } from "./mockData.js";
import { buildDynamicBlogs, buildDynamicGalleries, buildDynamicReviews } from "./photoStories.js";
import { getActiveSiteMediaState } from "./siteMedia.js";

const adminTables = new Set([
  "analytics",
  "banking",
  "blogs",
  "bookings",
  "destinations",
  "food",
  "gallery",
  "heritage",
  "notifications",
  "packages",
  "reports",
  "reviews",
  "schemes",
  "settings",
  "sports",
  "students",
  "temples",
  "training",
  "users",
]);

function isFallbackError(error) {
  const msg = String(error?.message ?? error ?? "");
  return (
    error?.code === "PGRST205" ||
    msg.includes("Could not find the table") ||
    msg.includes("fetch failed") ||
    msg.includes("ENOTFOUND") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("ETIMEDOUT")
  );
}

async function selectMany(table) {
  if (!supabase) {
    return mockData[table] ?? [];
  }
  try {
    const { data, error } = await supabase.from(table).select("*");
    if (error) {
      if (isFallbackError(error)) return mockData[table] ?? [];
      throw error;
    }
    return data && data.length > 0 ? data : mockData[table] ?? [];
  } catch (err) {
    if (isFallbackError(err)) {
      console.warn(`[AI Studio] Supabase offline for "${table}" — serving mock data.`);
      return mockData[table] ?? [];
    }
    throw err;
  }
}

async function selectBySlug(table, slug) {
  const mockMatch = (mockData[table] ?? []).find((item) => item.slug === slug) ?? null;
  if (!supabase) {
    return mockMatch;
  }
  try {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .eq("slug", slug)
      .maybeSingle();
    if (error) {
      if (isFallbackError(error)) return mockMatch;
      throw error;
    }
    return data ?? mockMatch;
  } catch (err) {
    if (isFallbackError(err)) {
      console.warn(`[AI Studio] Supabase offline for "${table}/${slug}" — serving mock data.`);
      return mockMatch;
    }
    throw err;
  }
}

function normalizePackage(row) {
  return {
    slug: row.slug,
    title: row.title ?? row.name,
    cities: row.cities ?? row.region ?? "",
    days: Number(row.days ?? row.duration_days ?? 0),
    price: Number(row.price ?? 0),
    mrp: Number(row.mrp ?? row.price ?? 0),
    type: row.type ?? row.category ?? "Package",
    rating: Number(row.rating ?? 0),
    image: row.image ?? row.image_key ?? "heroTaj",
    ...row,
  };
}

function normalizeDestination(row) {
  return {
    slug: row.slug,
    title: row.title ?? row.name,
    state: row.state ?? "",
    category: row.category ?? "Destination",
    region: row.region ?? "",
    season: row.season ?? "",
    duration: row.duration ?? "",
    rating: Number(row.rating ?? 0),
    image: row.image ?? row.image_key ?? "heroTaj",
    blurb: row.blurb ?? row.description ?? "",
    ...row,
  };
}

function normalizeBlog(row) {
  return {
    slug: row.slug,
    title: row.title,
    category: row.category ?? "Travel",
    read: Number(row.read ?? row.read_minutes ?? 0),
    image: row.image ?? row.image_key ?? "heroTaj",
    featured: Boolean(row.featured),
    trending: Boolean(row.trending),
    ...row,
  };
}

function normalizeAdminPackage(row) {
  const pkg = normalizePackage(row);
  const code =
    row.code ??
    String(pkg.slug ?? "")
      .split("-")
      .map((part) => part.slice(0, 3).toUpperCase())
      .join("-");
  const seats = Number(row.seats ?? 0);
  const sold = Number(row.sold ?? row.bookings ?? 0);
  const discount =
    row.discount != null || !pkg.mrp
      ? Number(row.discount ?? 0)
      : Math.max(0, Math.round(((pkg.mrp - pkg.price) / pkg.mrp) * 100));

  return {
    id: row.id,
    code,
    title: pkg.title,
    region: pkg.cities,
    duration: row.duration ?? `${Math.max(0, pkg.days - 1)}N/${pkg.days}D`,
    price: pkg.price,
    discount,
    seats,
    sold,
    status: row.status ?? "Published",
  };
}

function normalizeAdminDestination(row) {
  const destination = normalizeDestination(row);
  return {
    id: row.id,
    name: destination.title,
    state: destination.state,
    category: destination.category,
    rating: destination.rating,
    packages: Number(row.packages ?? row.package_count ?? 0),
    status: row.status ?? "Published",
  };
}

function normalizeAdminBlog(row) {
  const blog = normalizeBlog(row);
  const author = row.author ?? row.author_name ?? "Editorial";
  return {
    id: row.id,
    title: blog.title,
    author,
    initials:
      row.initials ??
      author
        .split(" ")
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase(),
    category: blog.category,
    views: Number(row.views ?? 0),
    updated: row.updated ?? row.updated_label ?? "",
    status: row.status ?? (blog.featured ? "Featured" : "Published"),
  };
}

export async function getPackages() {
  return (await selectMany("packages")).map(normalizePackage);
}

export async function getPackageBySlug(slug) {
  const row = await selectBySlug("packages", slug);
  return row ? normalizePackage(row) : null;
}

export async function getDestinations() {
  return (await selectMany("destinations")).map(normalizeDestination);
}

export async function getDestinationBySlug(slug) {
  const row = await selectBySlug("destinations", slug);
  return row ? normalizeDestination(row) : null;
}

export async function getBlogs() {
  const { uploadedPhotos } = await getActiveSiteMediaState();
  return buildDynamicBlogs(uploadedPhotos).map(normalizeBlog);
}

export async function getBlogBySlug(slug) {
  const { uploadedPhotos } = await getActiveSiteMediaState();
  const dynamicMatch = buildDynamicBlogs(uploadedPhotos).find((b) => b.slug === slug);
  if (dynamicMatch) return normalizeBlog(dynamicMatch);
  const row = await selectBySlug("blogs", slug);
  return row ? normalizeBlog(row) : null;
}

export async function getGalleries() {
  const { uploadedPhotos } = await getActiveSiteMediaState();
  return buildDynamicGalleries(uploadedPhotos);
}

export async function getReviews() {
  const { uploadedPhotos } = await getActiveSiteMediaState();
  const rows = await selectMany("reviews");
  return buildDynamicReviews(rows, uploadedPhotos);
}

export function addReview(review) {
  const created = {
    id: (mockData.reviews?.length ?? 0) + 1,
    author: String(review.author || "Traveller").slice(0, 80),
    city: String(review.city || "India").slice(0, 60),
    initials: String(review.author || "TR")
      .split(" ")
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase(),
    target: String(review.target || "India Trip").slice(0, 100),
    rating: Math.min(5, Math.max(1, Number(review.rating) || 5)),
    excerpt: String(review.excerpt || "").slice(0, 280),
    date: "Just now",
    status: "Approved",
    photos: Array.isArray(review.photos) ? review.photos.slice(0, 3) : [],
  };
  mockData.reviews.unshift(created);
  return created;
}

export async function getAdminCollection(collection) {
  if (!adminTables.has(collection)) return null;
  if (collection === "blogs") {
    const { uploadedPhotos } = await getActiveSiteMediaState();
    return buildDynamicBlogs(uploadedPhotos).map(normalizeAdminBlog);
  }
  if (collection === "gallery") {
    const { uploadedPhotos } = await getActiveSiteMediaState();
    return buildDynamicGalleries(uploadedPhotos);
  }
  if (collection === "reviews") {
    const { uploadedPhotos } = await getActiveSiteMediaState();
    return buildDynamicReviews(await selectMany(collection), uploadedPhotos);
  }
  const rows = await selectMany(collection);
  if (collection === "packages") return rows.map(normalizeAdminPackage);
  if (collection === "destinations") return rows.map(normalizeAdminDestination);
  return rows;
}
