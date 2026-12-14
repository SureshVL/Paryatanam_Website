import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Star } from "lucide-react";
import { PageShell } from "@/components/site/PageShell";
import { PageHero } from "@/components/site/PageHero";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { createReview, type ReviewPhoto } from "@/lib/api";
import { useDriveMedia } from "@/lib/drive-media-context";
import { cn } from "@/lib/utils";

export const Route = { component: NewReview };

const LOCATIONS = [
  "Indira Gandhi Tulip Garden, Srinagar",
  "Rumtek Monastery & Prayer Trail, Sikkim",
  "Snow-Capped Himalayan Peaks",
  "Tamil Nadu Dravidian Temple Circuit",
  "Ancient Stone Temple Heritage",
  "Baba Harbhajan Shrine & East Sikkim",
  "Hilltop White Temple & Fountain Gardens",
];

function NewReview() {
  const { photos } = useDriveMedia();
  const queryClient = useQueryClient();

  const [author, setAuthor] = useState("");
  const [city, setCity] = useState("");
  const [target, setTarget] = useState(LOCATIONS[0]);
  const [rating, setRating] = useState(5);
  const [excerpt, setExcerpt] = useState("");
  const [selectedPhotos, setSelectedPhotos] = useState<ReviewPhoto[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: createReview,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["reviews"] });
      setSubmitted(true);
    },
    onError: (err: any) => {
      setError(err?.message || "Could not submit review.");
    },
  });

  const togglePhoto = (photo: ReviewPhoto) => {
    setSelectedPhotos((prev) => {
      const exists = prev.some((p) => p.url === photo.url);
      if (exists) return prev.filter((p) => p.url !== photo.url);
      if (prev.length >= 2) return [prev[1], photo];
      return [...prev, photo];
    });
  };

  return (
    <PageShell>
      <PageHero
        eyebrow="Reviews"
        title="Share your travel story"
        description="Pick the place you visited, give a star rating, and attach your trip photos."
        crumbs={[{ label: "Home", to: "/" }, { label: "Share Review" }]}
      />
      <section className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
        {submitted ? (
          <div className="surface-card p-10 text-center">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="text-hero mt-4">Thank you</h2>
            <p className="mt-2 text-muted-foreground">
              Your review and photos are now live on the homepage.
            </p>
            <Button asChild variant="hero" className="mt-6">
              <Link to="/">View on Homepage</Link>
            </Button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              if (!excerpt.trim()) {
                setError("Please write a short sentence about your visit.");
                return;
              }
              mutation.mutate({
                author: author.trim() || "Traveller",
                city: city.trim() || "India",
                target,
                rating,
                excerpt: excerpt.trim(),
                photos: selectedPhotos,
              });
            }}
            className="surface-card p-6 sm:p-10 space-y-6"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="rev-author">Your name</Label>
                <Input
                  id="rev-author"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="e.g. Priya Rao"
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="rev-city">City</Label>
                <Input
                  id="rev-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Bengaluru"
                  className="mt-1.5"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
              <div>
                <Label htmlFor="rev-location">Visited location</Label>
                <select
                  id="rev-location"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="block mb-2">Star rating</Label>
                <Stars value={rating} onChange={setRating} />
              </div>
            </div>

            <Separator />

            <div>
              <Label htmlFor="story">Your short experience</Label>
              <Textarea
                id="story"
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                className="mt-1.5"
                rows={4}
                placeholder="Share a quick tip or highlight from your visit..."
              />
            </div>

            {photos.length > 0 && (
              <div>
                <Label>Attach up to 2 trip photos</Label>
                <div className="mt-2 grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                  {photos.slice(0, 12).map((p) => {
                    const url = p.publicUrl || "";
                    if (!url) return null;
                    const active = selectedPhotos.some((s) => s.url === url);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          togglePhoto({
                            url,
                            title: p.name.replace(/\.[^.]+$/, ""),
                            orientation: p.orientation,
                          })
                        }
                        className={cn(
                          "relative aspect-square overflow-hidden rounded-md border-2 transition-all",
                          active ? "border-primary ring-2 ring-primary/30" : "border-border opacity-80 hover:opacity-100"
                        )}
                        title={p.name}
                      >
                        <img
                          src={url}
                          alt={p.name}
                          className={`h-full w-full object-cover ${
                            p.orientation === "portrait" ? "object-top" : "object-center"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className="flex items-center justify-between pt-2">
              <Button asChild variant="ghost">
                <Link to="/">Cancel</Link>
              </Button>
              <Button type="submit" variant="hero" disabled={mutation.isPending}>
                {mutation.isPending ? "Publishing..." : "Submit review"}
              </Button>
            </div>
          </form>
        )}
      </section>
    </PageShell>
  );
}

function Stars({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          aria-label={`${n} star`}
          onClick={() => onChange(n)}
        >
          <Star
            className={cn(
              "h-6 w-6 transition-colors",
              n <= value ? "fill-accent text-accent" : "text-muted-foreground"
            )}
          />
        </button>
      ))}
    </div>
  );
}
