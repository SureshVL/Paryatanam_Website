import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Clock, Search, TrendingUp } from "lucide-react";
import { PageShell } from "@/components/site/PageShell";
import { PageHero } from "@/components/site/PageHero";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import destKerala from "@/assets/dest-kerala.jpg";
import destLadakh from "@/assets/dest-ladakh.jpg";
import destRaj from "@/assets/dest-rajasthan.jpg";
import destVaranasi from "@/assets/dest-varanasi.jpg";
import foodChaat from "@/assets/food-chaat.jpg";
import heroTaj from "@/assets/hero-taj.jpg";
import { getBlogs, type BlogRecord } from "@/lib/api";

export const Route = { component: BlogsPage };

const CATS = ["All", "Heritage", "Adventure", "Food", "Culture", "Season", "Itinerary", "Health"];

const blogImages: Record<string, string> = {
  heroTaj,
  destKerala,
  destLadakh,
  destRaj,
  destVaranasi,
  foodChaat,
};

function BlogsPage() {
  const { data: blogs = [], isLoading, isError } = useQuery({
    queryKey: ["blogs"],
    queryFn: getBlogs,
  });
  const featured = blogs.find((blog) => blog.featured) ?? blogs[0];
  const trending = blogs.filter((blog) => blog.trending);
  const grid = blogs.filter((blog) => !blog.featured && !blog.trending);

  return (
    <PageShell>
      <PageHero
        eyebrow="Travel Journal"
        title="Stories from across Bharat"
        description="Long-form writing, field notes and photo essays from our editors and travellers."
        crumbs={[{ label: "Home", to: "/" }, { label: "Blogs" }]}
      />
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading stories...</p>
        ) : isError || !featured ? (
          <p className="text-sm text-destructive">Unable to load stories from backend.</p>
        ) : (
          <article className="surface-card grid gap-0 overflow-hidden lg:grid-cols-2">
            <div className="img-zoom aspect-[16/10] lg:aspect-auto">
              <img
                src={blogImages[featured.image] ?? heroTaj}
                alt={featured.title}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex flex-col justify-center p-8 sm:p-10">
              <Badge className="w-fit bg-accent text-accent-foreground hover:bg-accent">Featured</Badge>
              <h2 className="text-hero mt-4">{featured.title}</h2>
              <p className="mt-4 text-muted-foreground">
                A quiet morning at India's most photographed monument, and what changes when you slow
                down enough to notice the light.
              </p>
              <div className="mt-6 flex items-center gap-4 text-sm text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Clock className="h-4 w-4" /> {featured.read} min read
                </span>
                <span>By Kabir Menon</span>
              </div>
              <Button asChild variant="hero" className="mt-6 w-fit">
                <Link to={`/blogs/${featured.slug}`}>Read story</Link>
              </Button>
            </div>
          </article>
        )}

        <div className="mt-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="surface-card flex items-center gap-2 rounded-xl p-2 md:w-96">
            <Search className="ml-2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search stories" className="h-10 border-0 shadow-none focus-visible:ring-0" />
          </div>
          <div className="flex flex-wrap gap-2">
            {CATS.map((category, index) => (
              <button
                key={category}
                className={
                  "rounded-full border px-3.5 py-1.5 text-sm " +
                  (index === 0
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card hover:border-primary/40")
                }
              >
                {category}
              </button>
            ))}
          </div>
        </div>

        <h2 className="text-h2 mt-12 flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-accent" /> Trending this week
        </h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {trending.map((blog) => <BlogCard key={blog.slug} blog={blog} />)}
        </div>

        <h2 className="text-h2 mt-14">Latest stories</h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {grid.map((blog) => <BlogCard key={blog.slug} blog={blog} />)}
        </div>
      </section>
    </PageShell>
  );
}

function BlogCard({ blog }: { blog: BlogRecord }) {
  const image = blogImages[blog.image] ?? heroTaj;
  return (
    <Link to={`/blogs/${blog.slug}`} className="surface-card hover-lift group block overflow-hidden">
      <div className="img-zoom aspect-[4/3]">
        <img src={image} alt={blog.title} className="h-full w-full object-cover" loading="lazy" />
      </div>
      <div className="p-5">
        <Badge variant="secondary" className="bg-royal-50 text-primary hover:bg-royal-50">
          {blog.category}
        </Badge>
        <h3 className="text-h4 mt-3">{blog.title}</h3>
        <p className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5" /> {blog.read} min read
        </p>
      </div>
    </Link>
  );
}
