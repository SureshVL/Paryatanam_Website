import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, Clock, Heart, MapPin } from "lucide-react";
import { PageShell } from "@/components/site/PageShell";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { getBlog, getBlogs, getGalleries } from "@/lib/api";
import { handleWebpWithOriginalFallback, resolveSiteImageUrl } from "@/lib/media-assets";

export const Route = { component: BlogDetails };

function BlogDetails() {
  const { slug = "" } = useParams();
  const [liked, setLiked] = useState(false);

  const { data: blog, isLoading, isError } = useQuery({
    queryKey: ["blog", slug],
    queryFn: () => getBlog(slug),
    enabled: Boolean(slug),
  });

  const { data: allBlogs = [] } = useQuery({
    queryKey: ["blogs"],
    queryFn: getBlogs,
  });

  const { data: galleries = [] } = useQuery({
    queryKey: ["galleries"],
    queryFn: getGalleries,
  });

  const coverSrc = resolveSiteImageUrl(blog?.webImage || blog?.image, "heroTaj");

  const matchingGallery = galleries.find((g) => g.id === blog?.galleryGroup);
  const relatedBlogs = allBlogs
    .filter((b) => b.slug !== slug && (b.category === blog?.category || !blog))
    .slice(0, 3);

  const initials =
    blog?.initials ||
    (blog?.author ?? "PT")
      .split(" ")
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();

  return (
    <PageShell>
      <article className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <nav className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link to="/blogs" className="hover:text-primary inline-flex items-center gap-1">
            <ArrowLeft className="h-3.5 w-3.5" /> Blogs
          </Link>
          <ChevronRight className="h-3 w-3" />
          <span>{blog?.category ?? "Journal"}</span>
        </nav>

        {isLoading ? (
          <p className="mt-8 text-sm text-muted-foreground">Loading story...</p>
        ) : isError || !blog ? (
          <div className="mt-8 space-y-4">
            <p className="text-sm text-destructive">Story not found.</p>
            <Button asChild variant="outline">
              <Link to="/blogs">Back to all blogs</Link>
            </Button>
          </div>
        ) : (
          <div className="mt-6 space-y-8">
            <header className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-secondary">{blog.category}</span>
                {blog.location && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" /> {blog.location}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> {blog.read} min read
                </span>
              </div>

              <h1 className="text-hero text-foreground">{blog.title}</h1>

              {blog.excerpt && (
                <p className="text-body-lg text-muted-foreground">{blog.excerpt}</p>
              )}
            </header>

            <div className="overflow-hidden rounded-xl border border-border bg-black/5">
              <img
                src={coverSrc}
                alt={blog.title}
                onError={(e) => {
                  handleWebpWithOriginalFallback(e.currentTarget, blog.image, "heroTaj");
                }}
                className={
                  blog.orientation === "portrait"
                    ? "mx-auto max-h-[540px] w-auto object-contain"
                    : "aspect-[16/10] w-full object-cover"
                }
              />
            </div>

            <div className="space-y-5 text-base leading-relaxed text-foreground/90">
              {(blog.paragraphs && blog.paragraphs.length > 0
                ? blog.paragraphs
                : [
                    blog.excerpt || "Captured during our journey across incredible India.",
                    "Arriving early in the morning brings out quiet light and unhurried moments along the path.",
                  ]
              ).map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>

            <Separator />

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-full bg-gradient-royal font-display text-xs font-semibold text-primary-foreground">
                  {initials}
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {blog.author ?? "Paryatanam Traveller"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {blog.location ?? "India"} · {blog.updated ?? "Recent trip"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant={liked ? "default" : "outline"}
                  size="sm"
                  onClick={() => setLiked((v) => !v)}
                >
                  <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} />
                  {liked ? "Saved" : "Like story"}
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link to="/gallery">Open Photo Gallery</Link>
                </Button>
              </div>
            </div>

            {matchingGallery && matchingGallery.photos.length > 1 && (
              <section className="pt-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-h3 text-foreground">More photos from {matchingGallery.title}</h2>
                  <Link to="/gallery" className="text-xs font-medium text-primary hover:underline">
                    View full gallery →
                  </Link>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  {matchingGallery.photos
                    .filter((p) => p.blogSlug !== blog.slug)
                    .slice(0, 3)
                    .map((p) => (
                      <Link
                        key={p.id}
                        to={`/blogs/${p.blogSlug}`}
                        className="surface-card hover-lift group overflow-hidden"
                      >
                        <div className="aspect-[4/3] overflow-hidden bg-muted">
                          <img
                            src={resolveSiteImageUrl(p.webUrl || p.url, "heroTaj")}
                            alt={p.title}
                            loading="lazy"
                            onError={(e) => {
                              handleWebpWithOriginalFallback(e.currentTarget, p.url, "heroTaj");
                            }}
                            className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 ${
                              p.orientation === "portrait" ? "object-top" : "object-center"
                            }`}
                          />
                        </div>
                        <p className="truncate px-3 py-2 text-xs font-medium text-foreground">
                          {p.title}
                        </p>
                      </Link>
                    ))}
                </div>
              </section>
            )}

            {relatedBlogs.length > 0 && (
              <section className="pt-4 space-y-4">
                <h2 className="text-h3 text-foreground">Related stories</h2>
                <div className="grid gap-4 sm:grid-cols-3">
                  {relatedBlogs.map((rb) => (
                    <Link
                      key={rb.slug}
                      to={`/blogs/${rb.slug}`}
                      className="surface-card hover-lift group block overflow-hidden"
                    >
                      <div className="aspect-[4/3] overflow-hidden bg-muted">
                        <img
                          src={resolveSiteImageUrl(rb.webImage || rb.image, "heroTaj")}
                          alt={rb.title}
                          loading="lazy"
                          onError={(e) => {
                            handleWebpWithOriginalFallback(e.currentTarget, rb.image, "heroTaj");
                          }}
                          className={`h-full w-full object-cover ${
                            rb.orientation === "portrait" ? "object-top" : "object-center"
                          }`}
                        />
                      </div>
                      <div className="p-3.5">
                        <h3 className="text-sm font-semibold text-foreground line-clamp-2">
                          {rb.title}
                        </h3>
                        <p className="mt-1 text-xs text-muted-foreground">{rb.read} min read</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </article>
    </PageShell>
  );
}
