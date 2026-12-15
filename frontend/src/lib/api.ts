export type BackendRoute = {
  path: string;
  api: string;
  status: "ready";
};

export async function getBackendRoutes() {
  const response = await fetch("/api/routes");
  if (!response.ok) {
    throw new Error(`Backend routes request failed: ${response.status}`);
  }
  return response.json() as Promise<{ count: number; routes: BackendRoute[] }>;
}

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem("pb_access_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function getJson<T>(url: string, headers?: Record<string, string>) {
  const response = await fetch(url, { headers: { ...headers } });
  if (!response.ok) {
    throw new Error(`${url} failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export type PackageRecord = {
  slug: string;
  title: string;
  cities: string;
  days: number;
  price: number;
  mrp: number;
  type: string;
  rating: number;
  image: string;
};

export type DestinationRecord = {
  slug: string;
  title: string;
  state: string;
  category: string;
  region: string;
  season: string;
  duration: string;
  rating: number;
  image: string;
  blurb: string;
};

export type BlogRecord = {
  id?: number;
  slug: string;
  title: string;
  category: string;
  galleryGroup?: string;
  location?: string;
  read: number;
  image: string;
  webImage?: string;
  orientation?: "landscape" | "portrait" | "square";
  featured?: boolean;
  trending?: boolean;
  author?: string;
  initials?: string;
  updated?: string;
  excerpt?: string;
  paragraphs?: string[];
};

export type GalleryPhotoItem = {
  id: string;
  title: string;
  url: string;
  webUrl?: string;
  orientation: "landscape" | "portrait" | "square";
  blogSlug: string;
};

export type GalleryCollection = {
  id: string;
  title: string;
  location: string;
  summary: string;
  photos: GalleryPhotoItem[];
};

export type ReviewPhoto = {
  url: string;
  webUrl?: string;
  title: string;
  orientation?: "landscape" | "portrait" | "square";
};

export type ReviewRecord = {
  id: number;
  author: string;
  city?: string;
  initials: string;
  target: string;
  rating: number;
  excerpt: string;
  date: string;
  status: string;
  photos?: ReviewPhoto[];
};

export const getPackages = () => getJson<PackageRecord[]>("/api/packages");
export const getPackage = (slug: string) => getJson<PackageRecord>(`/api/packages/${slug}`);
export const getDestinations = () => getJson<DestinationRecord[]>("/api/destinations");
export const getDestination = (slug: string) =>
  getJson<DestinationRecord>(`/api/destinations/${slug}`);
export const getBlogs = () => getJson<BlogRecord[]>("/api/blogs");
export const getBlog = (slug: string) => getJson<BlogRecord>(`/api/blogs/${slug}`);
export const getGalleries = () => getJson<GalleryCollection[]>("/api/galleries");
export const getReviews = () => getJson<ReviewRecord[]>("/api/reviews");
export async function createReview(payload: {
  author: string;
  city?: string;
  target: string;
  rating: number;
  excerpt: string;
  photos?: ReviewPhoto[];
}) {
  const response = await fetch("/api/reviews", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Review submit failed: ${response.status}`);
  }
  return response.json() as Promise<ReviewRecord>;
}
export const getAdminCollection = <T>(collection: string) =>
  getJson<T[]>(`/api/admin/${collection}`, authHeaders());
