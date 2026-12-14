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
  slug: string;
  title: string;
  category: string;
  read: number;
  image: string;
  featured?: boolean;
  trending?: boolean;
};

export const getPackages = () => getJson<PackageRecord[]>("/api/packages");
export const getPackage = (slug: string) => getJson<PackageRecord>(`/api/packages/${slug}`);
export const getDestinations = () => getJson<DestinationRecord[]>("/api/destinations");
export const getDestination = (slug: string) =>
  getJson<DestinationRecord>(`/api/destinations/${slug}`);
export const getBlogs = () => getJson<BlogRecord[]>("/api/blogs");
export const getBlog = (slug: string) => getJson<BlogRecord>(`/api/blogs/${slug}`);
export const getAdminCollection = <T>(collection: string) =>
  getJson<T[]>(`/api/admin/${collection}`, authHeaders());
