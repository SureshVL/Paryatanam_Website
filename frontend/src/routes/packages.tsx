import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CalendarDays, Heart, MapPin, Star, Users } from "lucide-react";
import { PageShell } from "@/components/site/PageShell";
import { PageHero } from "@/components/site/PageHero";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

import destKerala from "@/assets/dest-kerala.jpg";
import destLadakh from "@/assets/dest-ladakh.jpg";
import destRaj from "@/assets/dest-rajasthan.jpg";
import destGoa from "@/assets/dest-goa.jpg";
import destHimalaya from "@/assets/dest-himalaya.jpg";
import destTemple from "@/assets/dest-temple.jpg";
import destHampi from "@/assets/heritage-hampi.jpg";
import heroTaj from "@/assets/hero-taj.jpg";
import { getPackages, type PackageRecord } from "@/lib/api";

export const Route = { component: PackagesPage };

const packageImages: Record<string, string> = {
  heroTaj,
  destKerala,
  destLadakh,
  destRaj,
  destGoa,
  destHimalaya,
  destTemple,
  destHampi,
};

function PackagesPage() {
  const [page, setPage] = useState(1);
  const pageSize = 9;
  const {
    data: packages = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["packages"],
    queryFn: getPackages,
  });
  const pageCount = Math.max(1, Math.ceil(packages.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageItems = packages.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <PageShell>
      <PageHero
        eyebrow="Tour Packages"
        title="Curated journeys across India"
        description="Fully-planned itineraries with vetted hotels, certified guides and 24×7 support. Transparent pricing. Cancel free up to 48 hours."
        image={destRaj}
        crumbs={[{ label: "Home", to: "/" }, { label: "Packages" }]}
      />

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-[280px_1fr]">
          <aside className="surface-card sticky top-24 h-fit p-6">
            <h3 className="text-h4">Filters</h3>
            <Separator className="my-4" />
            <FilterGroup title="Travel type" options={["Family", "Adventure", "Luxury", "Student", "Religious"]} />
            <Separator className="my-4" />
            <FilterGroup title="Duration" options={["1–3 days", "4–7 days", "8–14 days", "15+ days"]} />
            <Separator className="my-4" />
            <FilterGroup title="Budget" options={["Under ₹15k", "₹15k–₹30k", "₹30k–₹60k", "₹60k+"]} />
            <Separator className="my-4" />
            <FilterGroup title="Includes" options={["Flights", "Hotels", "Meals", "Guide", "Transfers"]} />
          </aside>

          <div>
            <div className="flex items-center justify-between pb-4">
              <p className="text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">{packages.length}</span> packages · Sorted by relevance
              </p>
            </div>
            {isLoading ? (
              <PackageSkeletonGrid />
            ) : isError ? (
              <p className="text-sm text-destructive">Unable to load packages from backend.</p>
            ) : (
              <>
                <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                  {pageItems.map((p) => (
                    <PackageCard key={p.slug} p={p} />
                  ))}
                </div>
                {packages.length > pageSize && (
                  <div className="mt-10 flex items-center justify-center gap-1">
                    <Button variant="outline" size="sm" disabled={currentPage === 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
                    {Array.from({ length: Math.min(5, pageCount) }).map((_, index) => {
                      const n = index + 1;
                      return (
                        <Button key={n} variant={n === currentPage ? "outline" : "ghost"} size="sm" className={n === currentPage ? "bg-primary/10 text-primary" : ""} onClick={() => setPage(n)}>{n}</Button>
                      );
                    })}
                    <Button variant="outline" size="sm" disabled={currentPage === pageCount} onClick={() => setPage((p) => Math.min(pageCount, p + 1))}>Next</Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </section>
    </PageShell>
  );
}

function PackageSkeletonGrid() {
  return (
    <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }).map((_, index) => (
        <article key={index} className="surface-card overflow-hidden">
          <Skeleton className="aspect-[4/3] w-full rounded-none" />
          <div className="space-y-3 p-5">
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-28" />
            <div className="flex items-end justify-between">
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-9 w-20" />
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

function FilterGroup({ title, options }: { title: string; options: string[] }) {
  return (
    <div>
      <p className="text-overline mb-2 text-muted-foreground">{title}</p>
      {options.map((o) => (
        <label key={o} className="flex items-center gap-2 py-1.5 text-sm">
          <Checkbox /> {o}
        </label>
      ))}
    </div>
  );
}

function PackageCard({ p }: { p: PackageRecord }) {
  const image = packageImages[p.image] ?? destRaj;
  const off = Math.round(((p.mrp - p.price) / p.mrp) * 100);
  return (
    <article className="surface-card hover-lift group overflow-hidden">
      <div className="img-zoom relative aspect-[4/3]">
        <img src={image} alt={p.title} className="h-full w-full object-cover" loading="lazy" />
        <Badge className="absolute left-3 top-3 bg-accent text-accent-foreground hover:bg-accent">
          {off}% off
        </Badge>
        <button
          aria-label="Save"
          className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-background/90 shadow-sm hover:text-accent"
        >
          <Heart className="h-4 w-4" />
        </button>
      </div>
      <div className="p-5">
        <div className="flex items-center justify-between gap-2">
          <Badge variant="secondary" className="bg-royal-50 text-primary hover:bg-royal-50">
            {p.type}
          </Badge>
          <span className="flex items-center gap-1 text-sm font-semibold">
            <Star className="h-3.5 w-3.5 fill-accent text-accent" /> {p.rating}
          </span>
        </div>
        <h3 className="text-h4 mt-3">{p.title}</h3>
        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <MapPin className="h-3 w-3" /> {p.cities}
        </p>
        <div className="mt-4 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> {p.days} days</span>
          <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" /> 2+ pax</span>
        </div>
        <div className="mt-4 flex items-end justify-between">
          <div>
            <p className="font-display text-2xl font-semibold">₹{p.price.toLocaleString("en-IN")}</p>
            <p className="text-xs text-muted-foreground">
              <span className="line-through">₹{p.mrp.toLocaleString("en-IN")}</span> · per person
            </p>
          </div>
          <Button asChild variant="hero" size="sm">
            <Link to={`/packages/${p.slug}`}>Book now</Link>
          </Button>
        </div>
      </div>
    </article>
  );
}
