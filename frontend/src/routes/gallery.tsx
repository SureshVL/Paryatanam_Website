import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BookOpen, MapPin, X } from "lucide-react";
import { PageShell } from "@/components/site/PageShell";
import { PageHero } from "@/components/site/PageHero";
import { Button } from "@/components/ui/button";
import { getGalleries, type GalleryPhotoItem } from "@/lib/api";
import { handleWebpWithOriginalFallback, resolveSiteImageUrl } from "@/lib/media-assets";
import destHimalaya from "@/assets/dest-himalaya.jpg";

export const Route = { component: PublicGalleryPage };

type LightboxState = GalleryPhotoItem & {
  collectionTitle: string;
  location: string;
};

function PublicGalleryPage() {
  const { data: galleries = [], isLoading, isError } = useQuery({
    queryKey: ["galleries"],
    queryFn: getGalleries,
  });

  const [activeCollection, setActiveCollection] = useState<string>("all");
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const visibleGalleries = useMemo(() => {
    if (activeCollection === "all") return galleries;
    return galleries.filter((g) => g.id === activeCollection);
  }, [galleries, activeCollection]);

  const totalPhotos = useMemo(
    () => galleries.reduce((sum, g) => sum + g.photos.length, 0),
    [galleries]
  );

  const heroImage = useMemo(() => {
    const allPhotos = galleries.flatMap((g) => g.photos);
    const landscape = allPhotos.find((p) => p.orientation === "landscape") ?? allPhotos[0];
    return landscape
      ? resolveSiteImageUrl(landscape.webUrl || landscape.url, "destHimalaya")
      : destHimalaya;
  }, [galleries]);

  return (
    <PageShell>
      <PageHero
        eyebrow="Photo Galleries"
        title="Real journeys across India"
        description="Curated photo collections from Kashmir, Sikkim, the Himalayas, and South Indian heritage circuits."
        image={heroImage}
        crumbs={[{ label: "Home", to: "/" }, { label: "Galleries" }]}
      />

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-10">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-muted p-1">
            <button
              type="button"
              onClick={() => setActiveCollection("all")}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeCollection === "all"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All Collections ({totalPhotos})
            </button>
            {galleries.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setActiveCollection(g.id)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeCollection === g.id
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {g.title.split("&")[0].trim()} ({g.photos.length})
              </button>
            ))}
          </div>

          <Button asChild variant="outline" size="sm">
            <Link to="/blogs">
              <BookOpen className="h-4 w-4" /> Read Travel Blogs
            </Link>
          </Button>
        </div>

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading photo galleries...</p>
        ) : isError ? (
          <p className="text-sm text-destructive">Could not load galleries right now.</p>
        ) : (
          <div className="space-y-14">
            {visibleGalleries.map((collection) => (
              <div key={collection.id} className="space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-secondary flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5" /> {collection.location} · {collection.photos.length} photos
                    </p>
                    <h2 className="text-h2 mt-1 text-foreground">{collection.title}</h2>
                    <p className="mt-1 text-sm text-muted-foreground max-w-2xl">
                      {collection.summary}
                    </p>
                  </div>
                </div>

                <div className="columns-1 gap-4 space-y-4 sm:columns-2 lg:columns-3">
                  {collection.photos.map((photo) => (
                    <article
                      key={photo.id}
                      className="surface-card group break-inside-avoid overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            ...photo,
                            collectionTitle: collection.title,
                            location: collection.location,
                          })
                        }
                        className="block w-full overflow-hidden bg-muted text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <img
                          src={resolveSiteImageUrl(photo.webUrl || photo.url, "destHimalaya")}
                          alt={photo.title}
                          loading="lazy"
                          onError={(e) => {
                            handleWebpWithOriginalFallback(
                              e.currentTarget,
                              photo.url,
                              "destHimalaya"
                            );
                          }}
                          className={`w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] ${
                            photo.orientation === "portrait"
                              ? "aspect-[3/4] object-top"
                              : "aspect-[4/3] object-center"
                          }`}
                        />
                      </button>
                      <div className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {photo.title}
                          </p>
                          <p className="text-xs text-muted-foreground">{collection.location}</p>
                        </div>
                        <Link
                          to={`/blogs/${photo.blogSlug}`}
                          className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline whitespace-nowrap"
                        >
                          Story <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.title}
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-4xl overflow-hidden rounded-xl border border-white/15 bg-charcoal text-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{lightbox.title}</p>
                <p className="text-xs text-white/70">
                  {lightbox.collectionTitle} · {lightbox.location}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <Link
                  to={`/blogs/${lightbox.blogSlug}`}
                  className="text-xs font-medium text-sunset-300 hover:underline whitespace-nowrap"
                >
                  Read Story →
                </Link>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  aria-label="Close photo"
                  className="grid h-8 w-8 place-items-center rounded-full bg-white/10 hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex max-h-[78vh] items-center justify-center bg-black p-2">
              <img
                src={resolveSiteImageUrl(lightbox.url, "destHimalaya")}
                alt={lightbox.title}
                onError={(e) => {
                  e.currentTarget.src = destHimalaya;
                }}
                className="max-h-[74vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
