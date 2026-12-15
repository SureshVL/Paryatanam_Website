import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Clock, MapPin, Search, TrendingUp } from "lucide-react";
import { PageShell } from "@/components/site/PageShell";
import { PageHero } from "@/components/site/PageHero";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getBlogs, type BlogRecord } from "@/lib/api";
import { handleWebpWithOriginalFallback, resolveSiteImageUrl } from "@/lib/media-assets";

export const Route = { component: BlogsPage };

const BASE_CATS = ["All", "Kashmir", "Sikkim", "Himalayas", "Temples & Heritage", "India Highlights"];

function resolveBlogImg(imageKey: string) {
  return resolveSiteImageUrl(imageKey, "heroTaj");
}

function BlogsPage() {
  const { data: blogs = [], isLoading, isError } = useQuery({
    queryKey: ["blogs"],
    queryFn: getBlogs,
  });

  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchText, setSearchText] = useState("");

  const filteredBlogs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return blogs.filter((b) => {
      const catOk = selectedCategory === "All" || b.category === selectedCategory;
      if (!catOk) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        (b.location ?? "").toLowerCase().includes(q) ||
        (b.excerpt ?? "").toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q)
      );
    });
  }, [blogs, selectedCategory, searchText]);

  const categories = useMemo(() => {
    const present = new Set(blogs.map((b) => b.category).filter(Boolean));
    return BASE_CATS.filter((c) => c === "All" || present.has(c));
  }, [blogs]);

  const featured = blogs.find((blog) => blog.featured) ?? blogs[0];
  const isFiltering = selectedCategory !== "All" || searchText.trim().length > 0;
  const trending = isFiltering ? [] : filteredBlogs.filter((blog) => blog.trending);
  const grid = isFiltering
    ? filteredBlogs
    : filteredBlogs.filter((blog) => !blog.featured && !blog.trending);

  const heroBannerImg = useMemo(() => {
    const landscape = blogs.find((b) => b.orientation === "landscape") ?? featured;
    return landscape ? resolveBlogImg(landscape.webImage || landscape.image) : undefined;
  }, [blogs, featured]);

  return (
    <PageShell>
      <PageHero
        eyebrow="Travel Journal"
        title="Stories from across Bharat"
        description={`Short field notes and photo essays from our ${blogs.length || ""} real journeys across Kashmir, Sikkim, the Himalayas, and South Indian heritage.`}
        image={heroBannerImg}
        crumbs={[{ label: "Home", to: "/" }, { label: "Blogs" }]}
      />
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading stories...</p>
        ) : isError || !featured ? (
          <p className="text-sm text-destructive">Unable to load stories from backend.</p>
        ) : (
          !isFiltering && (
            <article className="surface-card grid gap-0 overflow-hidden lg:grid-cols-2">
              <div className="img-zoom aspect-[16/10] lg:aspect-auto lg:max-h-[420px] bg-muted">
                <img
                  src={resolveBlogImg(featured.webImage || featured.image)}
                  alt={featured.title}
                  onError={(e) => {
                    handleWebpWithOriginalFallback(e.currentTarget, featured.image, "heroTaj");
                  }}
                  className={`h-full w-full object-cover ${
                    featured.orientation === "portrait" ? "object-top" : "object-center"
                  }`}
                />
              </div>
              <div className="flex flex-col justify-center p-8 sm:p-10">
                <p className="text-xs font-medium text-secondary">
                  Featured · {featured.location ?? featured.category}
                </p>
                <h2 className="text-hero mt-3">{featured.title}</h2>
                <p className="mt-4 text-muted-foreground">
                  {featured.excerpt ??
                    "A short morning walk through one of India's most colourful seasonal landscapes."}
                </p>
                <div className="mt-6 flex items-center gap-3 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Clock className="h-4 w-4" /> {featured.read} min read
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>By {featured.author ?? "Paryatanam Traveller"}</span>
                </div>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Button asChild variant="hero">
                    <Link to={`/blogs/${featured.slug}`}>Read story</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link to="/gallery">View All {blogs.length} Photos</Link>
                  </Button>
                </div>
              </div>
            </article>
          )
        )}

        <div className="mt-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="surface-card flex items-center gap-2 rounded-xl p-1.5 md:w-80">
            <Search className="ml-2 h-4 w-4 text-muted-foreground shrink-0" />
            <Input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search stories or places..."
              className="h-9 border-0 shadow-none focus-visible:ring-0"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 rounded-lg bg-muted p-1">
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={
                  "whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors " +
                  (selectedCategory === category
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground")
                }
              >
                {category}
              </button>
            ))}
          </div>
        </div>

        {trending.length > 0 && (
          <>
            <h2 className="text-h2 mt-12 flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-accent" /> Highlights
            </h2>
            <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {trending.map((blog) => (
                <BlogCard key={blog.slug} blog={blog} />
              ))}
            </div>
          </>
        )}

        <h2 className="text-h2 mt-14">
          {isFiltering ? `Matching stories (${grid.length})` : `All photo stories (${blogs.length})`}
        </h2>
        {grid.length === 0 ? (
          <p className="mt-6 text-sm text-muted-foreground">No stories match that search.</p>
        ) : (
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {grid.map((blog) => (
              <BlogCard key={blog.slug} blog={blog} />
            ))}
          </div>
        )}
      </section>
    </PageShell>
  );
}

function BlogCard({ blog }: { blog: BlogRecord }) {
  const image = resolveBlogImg(blog.webImage || blog.image);
  return (
    <Link to={`/blogs/${blog.slug}`} className="surface-card hover-lift group block overflow-hidden">
      <div className="img-zoom aspect-[4/3] bg-muted">
        <img
          src={image}
          alt={blog.title}
          onError={(e) => {
            handleWebpWithOriginalFallback(e.currentTarget, blog.image, "heroTaj");
          }}
          className={`h-full w-full object-cover ${
            blog.orientation === "portrait" ? "object-top" : "object-center"
          }`}
          loading="lazy"
        />
      </div>
      <div className="p-5">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="font-medium text-primary">{blog.category}</span>
          {blog.location && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 truncate">
                <MapPin className="h-3 w-3 shrink-0" /> {blog.location}
              </span>
            </>
          )}
        </div>
        <h3 className="text-h4 mt-2 text-foreground">{blog.title}</h3>
        {blog.excerpt && (
          <p className="mt-1.5 text-sm text-muted-foreground line-clamp-2">{blog.excerpt}</p>
        )}
        <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5" /> {blog.read} min read
          {blog.author && (
            <>
              <span aria-hidden="true">·</span>
              <span>{blog.author}</span>
            </>
          )}
        </p>
      </div>
    </Link>
  );
}
