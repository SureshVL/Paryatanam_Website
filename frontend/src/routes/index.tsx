import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  CalendarDays,
  Camera,
  ChevronRight,
  CreditCard,
  DollarSign,
  Flag,
  GraduationCap,
  Heart,
  IndianRupee,
  Landmark,
  MapPin,
  Mountain,
  PlaneTakeoff,
  Play,
  Search,
  Ship,
  Sparkles,
  Star,
  Train,
  TrendingUp,
  Users,
  UtensilsCrossed,
  Wallet,
  Wand2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SmartImage } from "@/components/site/SmartImage";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import {
  useDriveMedia,
  type UnifiedPhoto,
  type WebsiteImageSlotKey,
} from "@/lib/drive-media-context";
import { getBlogs, getReviews, type ReviewPhoto } from "@/lib/api";
import { handleWebpWithOriginalFallback, resolveSiteImageUrl } from "@/lib/media-assets";

import heroTaj from "@/assets/hero-taj.jpg";
import heroTemple from "@/assets/hero-temple.jpg";
import destKerala from "@/assets/dest-kerala.jpg";
import destLadakh from "@/assets/dest-ladakh.jpg";
import destTemple from "@/assets/dest-temple.jpg";
import destRajasthan from "@/assets/dest-rajasthan.jpg";
import destVaranasi from "@/assets/dest-varanasi.jpg";
import destHimalaya from "@/assets/dest-himalaya.jpg";
import destGoa from "@/assets/dest-goa.jpg";
import destFood from "@/assets/dest-food.jpg";
import foodThali from "@/assets/food-thali.jpg";
import foodChaat from "@/assets/food-chaat.jpg";
import heritageHampi from "@/assets/heritage-hampi.jpg";
import newsletterBg from "@/assets/newsletter-bg.jpg";

export const Route = { component: Home };

function Home() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader transparentOnTop />
      <main>
        <Hero />
        <Stats />
        <FeaturedDestinations />
        <DriveGalleryShowcase />
        <GovernmentSchemes />
        <StudentTourism />
        <AIPlannerPreview />
        <HeritageStory />
        <TempleCircuit />
        <SportsAdventure />
        <FoodJourney />
        <Connectivity />
        <TrainingCenter />
        <BankingPartners />
        <Testimonials />
        <BlogsSection />
        <Newsletter />
      </main>
      <SiteFooter />
    </div>
  );
}

function pickRealPhotoFallback(
  photos: UnifiedPhoto[],
  keywords: string[],
  excludeUrls: Set<string> = new Set(),
  preferLandscape = true
): UnifiedPhoto | undefined {
  if (photos.length === 0) return undefined;
  const pool = photos.filter(
    (p) => (p.publicUrl || p.driveFileId) && !excludeUrls.has(p.publicUrl || p.id)
  );
  const candidates = pool.length > 0 ? pool : photos.filter((p) => p.publicUrl || p.driveFileId);
  const scored = candidates
    .map((p) => {
      const text = `${p.identifiedTitle || ""} ${p.name} ${p.aiCategory || ""} ${p.aiLocation || ""} ${p.aiSummary || ""}`.toLowerCase();
      let score = 0;
      for (const kw of keywords) {
        if (text.includes(kw)) score += 4;
      }
      if (preferLandscape && p.orientation === "landscape") score += 2;
      if (
        text.includes("selfie") ||
        text.includes("posing") ||
        text.includes("standing") ||
        text.includes("man in ") ||
        text.includes("traveler")
      ) {
        score -= 3;
      }
      return { p, score };
    })
    .sort((a, b) => b.score - a.score);
  return scored[0]?.p;
}

/* ─────────────── HERO ─────────────── */
function Hero() {
  const { photos, slotAssignments } = useDriveMedia();
  const realHero = !slotAssignments.heroTemple
    ? pickRealPhotoFallback(photos, ["temple", "gopuram", "shiva", "himalaya", "monastery"])
    : undefined;

  return (
    <section className="relative -mt-[72px]">
      <div className="relative h-[600px] overflow-hidden md:h-[700px] lg:h-[820px]">
        <div className="absolute inset-0 scale-110 animate-[hero-zoom_20s_ease-out_forwards]">
          <SmartImage
            slotKey="heroTemple"
            publicUrl={slotAssignments.heroTemple?.publicUrl ?? realHero?.publicUrl}
            driveFileId={slotAssignments.heroTemple?.fileId ?? realHero?.driveFileId}
            fallbackSrc={heroTemple}
            alt="Grand Indian heritage and sacred architecture"
            width={1920}
            height={1088}
            className="h-full w-full object-cover"
          />
        </div>
        <div className="temple-scrim absolute inset-0" />
        <div className="absolute inset-0 flex items-center">
          <div className="mx-auto w-full max-w-7xl px-4 pt-24 sm:px-6 lg:px-8">
            <p className="text-overline animate-fade-up text-sunset-300 [animation-delay:200ms]">
              India's Digital Tourism Ecosystem
            </p>
            <h1 className="text-display animate-fade-up mt-4 max-w-3xl [animation-delay:400ms]">
              <span className="bg-gradient-to-r from-primary-foreground via-sunset-300 to-emerald-300 bg-clip-text text-transparent">
                Discover exotic heritage,
              </span>
              <br />
              <span className="text-primary-foreground/90 font-medium">one story at a time.</span>
            </h1>
            <p className="text-body-lg animate-fade-up mt-5 max-w-xl text-primary-foreground/85 [animation-delay:600ms]">
              Heritage, culture, adventure and food — planned intelligently, booked with trust,
              and told with the depth India deserves.
            </p>
            <div className="animate-fade-up mt-8 flex flex-wrap gap-3 [animation-delay:800ms]">
              <Button variant="hero" size="xl">
                Explore India
              </Button>
              <Button
                variant="outline"
                size="xl"
                className="border-primary-foreground/40 bg-transparent text-primary-foreground hover:border-primary-foreground hover:bg-white/10 hover:text-primary-foreground"
              >
                <Sparkles className="h-4 w-4" /> Plan with AI
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Floating search card */}
      <div className="relative z-10 mx-auto -mt-24 max-w-6xl px-4 sm:-mt-28 sm:px-6 lg:px-8">
        <div className="surface-card animate-fade-up p-4 shadow-xl backdrop-blur-sm md:p-6 [animation-delay:1s]">
          <div className="grid gap-3 md:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_auto]">
            <SearchField icon={MapPin} label="Destination" placeholder="Where to?" />
            <SearchField icon={CalendarDays} label="Travel Dates" placeholder="Add dates" />
            <SearchField icon={Users} label="Travelers" placeholder="2 adults" />
            <SearchField icon={IndianRupee} label="Budget" placeholder="₹ Any" />
            <SearchField icon={Sparkles} label="Travel Style" placeholder="Heritage" />
            <Button variant="hero" size="lg" className="md:h-auto md:self-stretch md:px-6">
              <Search className="h-4 w-4" /> Search
            </Button>
          </div>
        </div>
      </div>

      <HeroMarquee />
    </section>
  );
}

function stripFileExt(name: string) {
  return name.replace(/\.[^.]+$/, "");
}

function HeroMarquee() {
  const { marqueePhotos } = useDriveMedia();
  const [selectedPhoto, setSelectedPhoto] = useState<UnifiedPhoto | null>(null);
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setBrokenIds(new Set());
  }, [marqueePhotos]);

  const visiblePhotos = useMemo(
    () => marqueePhotos.filter((p) => !brokenIds.has(p.id)),
    [marqueePhotos, brokenIds]
  );

  if (visiblePhotos.length === 0) return null;

  const loopedPhotos = [...visiblePhotos, ...visiblePhotos];

  return (
    <div className="bg-card border-b border-border pt-10 pb-8">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2.5 text-sm">
          <span className="text-overline text-secondary">Real India Showcase</span>
          <span aria-hidden="true" className="text-muted-foreground">·</span>
          <span className="text-muted-foreground tabular-nums">
            {visiblePhotos.length} authentic high-resolution travel moments
          </span>
        </div>
        <Link
          to="/drive-photos"
          className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1 whitespace-nowrap"
        >
          Manage photos <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="pb-marquee-wrap relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 sm:w-24 bg-gradient-to-r from-card to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 sm:w-24 bg-gradient-to-l from-card to-transparent"
        />

        <div className="pb-marquee-track gap-4 px-4">
          {loopedPhotos.map((photo, idx) => {
            const title = stripFileExt(photo.name);
            const aspectClass =
              photo.orientation === "portrait"
                ? "aspect-[3/4]"
                : photo.orientation === "square"
                ? "aspect-square"
                : "aspect-[4/3]";
            const focusClass =
              photo.orientation === "portrait" ? "object-cover object-top" : "object-cover object-center";

            return (
              <button
                key={`${photo.id}-${idx}`}
                type="button"
                onClick={() => setSelectedPhoto(photo)}
                className={`group relative shrink-0 h-44 sm:h-52 lg:h-56 ${aspectClass} overflow-hidden rounded-lg border border-border bg-muted text-left transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                title={title}
              >
                <SmartImage
                  driveFileId={photo.driveFileId}
                  publicUrl={photo.publicUrl}
                  webUrl={photo.webUrl}
                  thumbnailLink={photo.thumbnailLink}
                  fallbackSrc={heroTaj}
                  fallbackMode="hide"
                  onBroken={() => {
                    setBrokenIds((prev) => {
                      if (prev.has(photo.id)) return prev;
                      const next = new Set(prev);
                      next.add(photo.id);
                      return next;
                    });
                  }}
                  alt={title}
                  decoding="async"
                  className={`h-full w-full ${focusClass} transition-transform duration-500 group-hover:scale-105`}
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-3 text-white">
                  <p className="truncate text-xs font-medium leading-snug">{title}</p>
                  <p className="mt-0.5 text-[11px] text-white/75 tabular-nums">
                    {photo.resolutionTier}
                    {photo.width > 0 ? ` · ${photo.width}×${photo.height}` : ""}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {selectedPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={stripFileExt(selectedPhoto.name)}
          onClick={() => setSelectedPhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-4xl overflow-hidden rounded-xl border border-white/15 bg-charcoal text-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {stripFileExt(selectedPhoto.name)}
                </p>
                <p className="mt-0.5 text-xs text-white/70 tabular-nums">
                  {selectedPhoto.resolutionTier}
                  {selectedPhoto.width > 0 ? ` · ${selectedPhoto.width}×${selectedPhoto.height}px` : ""}
                  {selectedPhoto.orientation ? ` · ${selectedPhoto.orientation}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  to="/drive-photos"
                  className="text-xs font-medium text-sunset-300 hover:underline whitespace-nowrap"
                >
                  Open in Studio
                </Link>
                <button
                  type="button"
                  onClick={() => setSelectedPhoto(null)}
                  aria-label="Close photo preview"
                  className="grid h-8 w-8 place-items-center rounded-full bg-white/10 hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex max-h-[78vh] items-center justify-center bg-black p-2">
              <SmartImage
                driveFileId={selectedPhoto.driveFileId}
                publicUrl={selectedPhoto.publicUrl}
                preferOriginal
                thumbnailLink={selectedPhoto.thumbnailLink}
                fallbackSrc={heroTaj}
                alt={stripFileExt(selectedPhoto.name)}
                className="max-h-[74vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SearchField({
  icon: Icon,
  label,
  placeholder,
}: {
  icon: React.ElementType;
  label: string;
  placeholder: string;
}) {
  return (
    <label className="group flex flex-col gap-1 rounded-md border border-transparent px-3 py-2 transition-colors hover:border-border hover:bg-muted/50">
      <span className="text-overline text-[10px] text-muted-foreground">{label}</span>
      <span className="flex items-center gap-2 text-sm text-foreground">
        <Icon className="h-4 w-4 text-primary" />
        <input
          className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          placeholder={placeholder}
        />
      </span>
    </label>
  );
}

/* ─────────────── STATS ─────────────── */
function Stats() {
  const stats = [
    { value: "40+", label: "UNESCO Heritage Sites" },
    { value: "28", label: "States & Union Cultures" },
    { value: "5,000+", label: "Verified Local Guides" },
    { value: "1M+", label: "Travellers Inspired" },
  ];
  return (
    <section className="border-b border-border bg-card">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-4 py-16 sm:px-6 md:grid-cols-4 lg:px-8">
        {stats.map((s) => (
          <div key={s.label} className="text-center">
            <p className="text-h1 text-primary">{s.value}</p>
            <p className="mt-1 text-sm text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ─────────────── FEATURED DESTINATIONS ─────────────── */
function FeaturedDestinations() {
  const { photos, slotAssignments } = useDriveMedia();
  const baseDestinations: Array<{
    slotKey: WebsiteImageSlotKey;
    image: string;
    title: string;
    state: string;
    category: string;
    rating: number;
    season: string;
    price: number;
    desc: string;
  }> = [
    { slotKey: "destKerala", image: destKerala, title: "Kerala Backwaters", state: "Kerala", category: "Nature", rating: 4.9, season: "Sep – Mar", price: 12999, desc: "Palm-lined canals, houseboat sunsets and Ayurvedic stillness." },
    { slotKey: "destLadakh", image: destLadakh, title: "Pangong & Ladakh", state: "Ladakh", category: "Adventure", rating: 4.8, season: "May – Sep", price: 24999, desc: "High-altitude lakes, monasteries and Himalayan silence." },
    { slotKey: "destRajasthan", image: destRajasthan, title: "Royal Rajasthan", state: "Rajasthan", category: "Heritage", rating: 4.9, season: "Oct – Mar", price: 18499, desc: "Amber forts, palaces and desert camps under starlit skies." },
    { slotKey: "destVaranasi", image: destVaranasi, title: "Varanasi Ghats", state: "Uttar Pradesh", category: "Religious", rating: 4.9, season: "Oct – Mar", price: 9499, desc: "Sunrise aarti on the Ganges — India's spiritual heartbeat." },
    { slotKey: "destGoa", image: destGoa, title: "Goa Coastline", state: "Goa", category: "Beach", rating: 4.7, season: "Nov – Feb", price: 14999, desc: "Palm-shaded beaches, Portuguese heritage and coastal cuisine." },
    { slotKey: "destHimalaya", image: destHimalaya, title: "Himachal Peaks", state: "Himachal Pradesh", category: "Adventure", rating: 4.8, season: "Mar – Jun", price: 16999, desc: "Himalayan treks above the clouds with alpine villages." },
    { slotKey: "destTemple", image: destTemple, title: "Meenakshi Circuit", state: "Tamil Nadu", category: "Religious", rating: 4.9, season: "Nov – Feb", price: 11499, desc: "Dravidian gopurams and temple towns of the deep south." },
    { slotKey: "heritageHampi", image: heritageHampi, title: "Hampi Ruins", state: "Karnataka", category: "Heritage", rating: 4.8, season: "Oct – Feb", price: 10999, desc: "Vijayanagara stone empire scattered across boulder valleys." },
  ];

  const cards = (() => {
    if (photos.length === 0) {
      return baseDestinations.map((d) => ({
        ...d,
        realUrl: undefined as string | undefined,
        realDriveId: undefined as string | undefined,
        to: "/destinations",
      }));
    }

    const usedUrls = new Set<string>();
    const matchedRealCards = baseDestinations
      .filter((d) => Boolean(slotAssignments[d.slotKey]?.publicUrl || slotAssignments[d.slotKey]?.fileId))
      .map((d) => {
        const assigned = slotAssignments[d.slotKey];
        if (assigned?.publicUrl) usedUrls.add(assigned.publicUrl);
        return {
          ...d,
          realUrl: assigned?.publicUrl,
          realDriveId: assigned?.fileId,
          to: "/destinations",
        };
      });

    const extraRealCards: Array<{
      slotKey?: WebsiteImageSlotKey;
      image: string;
      realUrl?: string;
      realDriveId?: string;
      title: string;
      state: string;
      category: string;
      rating: number;
      season: string;
      price: number;
      desc: string;
      to: string;
    }> = [];

    const scenicThemes = [
      ["tulip", "kashmir", "srinagar", "dal lake"],
      ["rumtek", "sikkim", "monastery", "nalanda"],
      ["ganga", "rishikesh", "river"],
      ["himalaya", "snow", "peak", "mountain"],
      ["fountain", "white temple", "garden"],
      ["gopuram", "mandapam", "temple", "stone"],
      ["prayer", "forest", "bamboo", "shrine"],
      ["valley", "lake", "cottage"],
    ];

    let themeIdx = 0;
    while (matchedRealCards.length + extraRealCards.length < 8) {
      const kws = scenicThemes[themeIdx % scenicThemes.length];
      themeIdx++;
      const pick = pickRealPhotoFallback(photos, kws, usedUrls, false);
      if (!pick) break;
      const key = pick.publicUrl || pick.id;
      if (usedUrls.has(key) && themeIdx > scenicThemes.length) break;
      usedUrls.add(key);

      const cleanTitle = stripFileExt(pick.identifiedTitle || pick.name);
      extraRealCards.push({
        image: destHimalaya,
        realUrl: pick.publicUrl,
        realDriveId: pick.driveFileId,
        title: cleanTitle,
        state: pick.aiLocation || "India",
        category: pick.aiCategory || "Real Journey",
        rating: 4.9,
        season: "Oct – May",
        price: 12999,
        desc: pick.aiSummary || "Captured live from our verified photography collection across India.",
        to: "/gallery",
      });
      if (themeIdx > 24) break;
    }

    return [...matchedRealCards, ...extraRealCards].slice(0, 8);
  })();

  return (
    <section className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8">
      <SectionHeader
        eyebrow="Curated Journeys"
        title="Signature destinations"
        subtitle="Verified experiences across India's most iconic regions."
        action={
          <Button asChild variant="outline">
            <Link to="/gallery">
              View all destinations <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        }
      />
      <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((d) => (
          <article key={`${d.title}-${d.realUrl ?? d.slotKey}`} className="surface-card hover-lift group overflow-hidden">
            <Link to={d.to} className="block">
              <div className="img-zoom relative aspect-[4/5] bg-muted">
                <SmartImage
                  slotKey={d.slotKey}
                  publicUrl={d.realUrl}
                  driveFileId={d.realDriveId}
                  fallbackSrc={d.image}
                  alt={`${d.title}, ${d.state}`}
                  loading="lazy"
                  width={800}
                  height={1000}
                  className="h-full w-full object-cover"
                />
                <span
                  aria-label="Add to wishlist"
                  className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-white/95 text-slate-ink shadow-sm transition-colors hover:text-accent"
                >
                  <Heart className="h-4 w-4" />
                </span>
                <Badge className="absolute left-3 top-3 bg-white/95 text-foreground hover:bg-white">
                  {d.category}
                </Badge>
              </div>
            </Link>
            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground truncate">
                  <MapPin className="h-3.5 w-3.5 shrink-0" /> {d.state}
                </p>
                <span className="flex items-center gap-1 text-sm font-medium shrink-0">
                  <Star className="h-4 w-4 fill-accent text-accent" /> {d.rating.toFixed(1)}
                </span>
              </div>
              <h3 className="text-h4 mt-2 text-foreground line-clamp-1">{d.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground line-clamp-2">
                {d.desc}
              </p>
              <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
                <div>
                  <p className="text-[11px] text-muted-foreground">Best season</p>
                  <p className="text-xs font-medium text-foreground">{d.season}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-muted-foreground">from</p>
                  <p className="font-display text-base font-semibold text-primary">
                    ₹{d.price.toLocaleString("en-IN")}
                  </p>
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/* ─────────────── REAL GOOGLE DRIVE & UPLOADED PHOTOS SHOWCASE ─────────────── */
function DriveGalleryShowcase() {
  const {
    needsAuth,
    isConnecting,
    isLoadingPhotos,
    isSyncingWebsite,
    preferredAccountEmail,
    photos,
    slotAssignments,
    connectGoogleDrive,
    autoAssignBestHighResPhotos,
  } = useDriveMedia();

  const topPhotos = photos.slice(0, 6);
  const hasSavedAssignments = Object.keys(slotAssignments).length > 0;

  return (
    <section className="border-y border-border bg-sand/70 py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-overline flex items-center gap-2 text-secondary">
              <Camera className="h-4 w-4" /> Real High-Resolution Photography
            </p>
            <h2 className="text-h2 mt-2 text-foreground">
              {topPhotos.length > 0
                ? "Your sharpest real travel photos, live on the site"
                : "Replace placeholder pics with your real Google Drive or Google Photos"}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
              {topPhotos.length > 0
                ? `Showing top ${topPhotos.length} of ${photos.length} verified high-resolution photos. Matching shots appear on destination cards, while the rest showcase smoothly in the Hero Marquee.`
                : hasSavedAssignments
                ? "Your verified photo layout is active across the site. Open Photo Studio to upload more photos from Google Photos or connect Drive."
                : `Connect ${preferredAccountEmail || "Google Drive"} or upload downloaded photos from Google Photos to showcase real travel photography across the site.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {photos.length > 0 && (
              <Button
                variant="hero"
                onClick={() => autoAssignBestHighResPhotos()}
                disabled={isLoadingPhotos || isSyncingWebsite}
              >
                <Wand2 className="h-4 w-4" />{" "}
                {isSyncingWebsite ? "Publishing..." : "Match Best Photos Across Site"}
              </Button>
            )}
            {needsAuth && (
              <GoogleSignInButton
                onClick={() => connectGoogleDrive(preferredAccountEmail)}
                disabled={isConnecting}
                label={
                  isConnecting
                    ? "Connecting..."
                    : preferredAccountEmail.trim()
                    ? `Connect ${preferredAccountEmail.trim()}`
                    : "Sign in with Google"
                }
              />
            )}
            <Button asChild variant="outline">
              <Link to="/gallery">
                View All Galleries ({photos.length}) <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <Link to="/drive-photos">Photo Studio</Link>
            </Button>
          </div>
        </div>

        {topPhotos.length > 0 && (
          <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {topPhotos.map((photo) => {
              const title = stripFileExt(photo.name);
              return (
                <Link
                  key={photo.id}
                  to="/drive-photos"
                  className="surface-card img-zoom group relative aspect-[4/3] overflow-hidden"
                >
                  <SmartImage
                    driveFileId={photo.driveFileId}
                    publicUrl={photo.publicUrl}
                    thumbnailLink={photo.thumbnailLink}
                    fallbackSrc={heroTaj}
                    alt={title}
                    className={`h-full w-full object-cover ${
                      photo.orientation === "portrait" ? "object-top" : "object-center"
                    }`}
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-2 text-white">
                    <p className="truncate text-[11px] font-medium">{title}</p>
                    <p className="text-[10px] text-white/80 tabular-nums">
                      {photo.resolutionTier}
                      {photo.width > 0 ? ` · ${photo.width}×${photo.height}` : ""}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

/* ─────────────── GOVERNMENT SCHEMES ─────────────── */
function GovernmentSchemes() {
  const schemes = [
    {
      title: "Dekho Apna Desh",
      body: "A nationwide movement encouraging Indians to explore domestic destinations and support local economies.",
      eligibility: "All Indian travellers",
      tag: "Flagship Campaign",
    },
    {
      title: "Swadesh Darshan 2.0",
      body: "Integrated development of theme-based tourist circuits across India with world-class infrastructure.",
      eligibility: "State partnerships",
      tag: "Infrastructure",
    },
    {
      title: "PRASHAD Scheme",
      body: "Pilgrimage rejuvenation and spiritual heritage augmentation drive for temple towns and religious circuits.",
      eligibility: "Registered pilgrims",
      tag: "Religious Tourism",
    },
  ];
  return (
    <section className="bg-royal-50/60 py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          eyebrow="Government of India"
          title="Verified tourism initiatives"
          subtitle="Official schemes from the Ministry of Tourism — transparent, trusted, and open to all."
          icon={Flag}
        />
        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {schemes.map((s) => (
            <article key={s.title} className="surface-card hover-lift flex flex-col gap-4 p-7">
              <div className="flex items-center justify-between">
                <span className="grid h-11 w-11 place-items-center rounded-md bg-gradient-royal text-primary-foreground shadow-sm">
                  <Landmark className="h-5 w-5" />
                </span>
                <Badge variant="secondary" className="bg-royal-100 text-royal-700 hover:bg-royal-100">
                  {s.tag}
                </Badge>
              </div>
              <div>
                <h3 className="text-h3 text-foreground">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
              </div>
              <div className="mt-auto flex items-center justify-between border-t border-border pt-4">
                <div>
                  <p className="text-[11px] text-muted-foreground">Eligibility</p>
                  <p className="text-xs font-medium text-foreground">{s.eligibility}</p>
                </div>
                <Button variant="ghost" size="sm" className="text-primary hover:text-primary">
                  Learn More <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ─────────────── STUDENT TOURISM ─────────────── */
function StudentTourism() {
  const tours = [
    { title: "Heritage Circuit — Rajasthan", price: 8999, duration: "6 days", group: "30–45", highlight: "History & architecture" },
    { title: "Science Trail — ISRO Bengaluru", price: 6499, duration: "4 days", group: "25–40", highlight: "STEM & innovation" },
    { title: "Nature Camp — Himachal", price: 7999, duration: "5 days", group: "20–35", highlight: "Ecology & adventure" },
    { title: "Industrial Visit — Mumbai", price: 5999, duration: "3 days", group: "30–50", highlight: "Business & industry" },
  ];
  return (
    <section className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8">
      <SectionHeader
        eyebrow="Student & Educational"
        title="Learning journeys, thoughtfully planned"
        subtitle="Curated school, college and industrial tours — affordable, safe and academically enriching."
        icon={GraduationCap}
        action={<Button variant="outline">School programs <ArrowRight className="h-4 w-4" /></Button>}
      />
      <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {tours.map((t) => (
          <article key={t.title} className="surface-card hover-lift flex flex-col gap-4 p-6">
            <span className="grid h-11 w-11 place-items-center rounded-md bg-emerald-50 text-emerald-700">
              <GraduationCap className="h-5 w-5" />
            </span>
            <h3 className="text-h4 text-foreground">{t.title}</h3>
            <p className="text-sm text-muted-foreground">{t.highlight}</p>
            <dl className="mt-auto grid grid-cols-3 gap-2 border-t border-border pt-4 text-xs">
              <div>
                <dt className="text-muted-foreground">Duration</dt>
                <dd className="mt-0.5 font-medium text-foreground">{t.duration}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Group</dt>
                <dd className="mt-0.5 font-medium text-foreground">{t.group}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">From</dt>
                <dd className="mt-0.5 font-medium text-primary">₹{t.price.toLocaleString("en-IN")}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
    </section>
  );
}

/* ─────────────── AI PLANNER ─────────────── */
function AIPlannerPreview() {
  const { photos, slotAssignments } = useDriveMedia();
  const realPlannerPhoto = !slotAssignments.destRajasthan
    ? pickRealPhotoFallback(photos, ["valley", "temple", "monastery", "tulip"])
    : undefined;
  const day = [
    { time: "Day 1", title: "Arrival in Jaipur", body: "City palace, Hawa Mahal & Chokhi Dhani dinner" },
    { time: "Day 2", title: "Amber Fort & Nahargarh", body: "Sunrise elephant ride and heritage stepwells" },
    { time: "Day 3", title: "Jodhpur Blue City", body: "Mehrangarh Fort and rooftop cafe crawl" },
  ];
  return (
    <section className="bg-gradient-royal py-24 text-primary-foreground">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:items-center lg:px-8">
        <div>
          <p className="text-overline text-sunset-200">AI Trip Planner</p>
          <h2 className="text-hero mt-3">Your itinerary, imagined intelligently.</h2>
          <p className="text-body-lg mt-4 max-w-lg text-primary-foreground/80">
            Tell us your time, budget and interests. Our AI planner blends heritage, food and
            hidden gems into a day-by-day journey — instantly.
          </p>
          <ul className="mt-6 space-y-3 text-sm text-primary-foreground/85">
            {["Personalised to your travel style", "Verified stays and local guides", "Editable maps & offline mode"].map((f) => (
              <li key={f} className="flex items-center gap-3">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-white/15">
                  <Sparkles className="h-3 w-3" />
                </span>
                {f}
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button variant="hero" size="lg">
              Create My AI Itinerary
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="border-primary-foreground/40 bg-transparent text-primary-foreground hover:bg-white/10 hover:text-primary-foreground"
            >
              <Play className="h-4 w-4" /> Watch demo
            </Button>
          </div>
        </div>

        {/* Preview panel */}
        <div className="surface-card overflow-hidden !bg-white/95 p-0 text-foreground shadow-xl">
          <div className="flex items-center justify-between border-b border-border p-4">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-md bg-gradient-sunset text-accent-foreground">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold">Rajasthan Heritage · 6 days</p>
                <p className="text-xs text-muted-foreground">₹18,499 · 2 travellers · Oct 12</p>
              </div>
            </div>
            <Badge className="bg-emerald-50 text-emerald-700 hover:bg-emerald-50">Draft</Badge>
          </div>
          <div className="grid grid-cols-[1fr_1fr]">
            <div className="border-r border-border p-4">
              <p className="text-overline text-muted-foreground">Itinerary</p>
              <ol className="mt-3 space-y-3">
                {day.map((d) => (
                  <li key={d.time} className="rounded-md border border-border p-3">
                    <p className="text-[11px] font-semibold text-primary">{d.time}</p>
                    <p className="mt-0.5 text-sm font-semibold">{d.title}</p>
                    <p className="text-xs text-muted-foreground">{d.body}</p>
                  </li>
                ))}
              </ol>
            </div>
            <div className="relative">
              <SmartImage
                slotKey="destRajasthan"
                publicUrl={slotAssignments.destRajasthan?.publicUrl ?? realPlannerPhoto?.publicUrl}
                driveFileId={slotAssignments.destRajasthan?.fileId ?? realPlannerPhoto?.driveFileId}
                fallbackSrc={destRajasthan}
                alt="India heritage trip preview"
                loading="lazy"
                width={600}
                height={600}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-tr from-primary/40 via-transparent to-transparent" />
              <div className="absolute bottom-4 left-4 rounded-md bg-white/95 p-3 text-xs shadow-sm">
                <p className="font-semibold text-foreground">3 stops · 412 km</p>
                <p className="text-muted-foreground">Jaipur → Jodhpur → Udaipur</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ─────────────── HERITAGE STORY ─────────────── */
function HeritageStory() {
  const { photos, slotAssignments } = useDriveMedia();
  const realSecondStory = !slotAssignments.destRajasthan
    ? pickRealPhotoFallback(
        photos,
        ["stone", "pillars", "temple", "chariot", "cave"],
        new Set(slotAssignments.heritageHampi?.publicUrl ? [slotAssignments.heritageHampi.publicUrl] : [])
      )
    : undefined;
  const stories: Array<{
    slotKey: WebsiteImageSlotKey;
    realPhoto?: UnifiedPhoto;
    image: string;
    eyebrow: string;
    title: string;
    body: string;
  }> = [
    {
      slotKey: "heritageHampi",
      image: heritageHampi,
      eyebrow: "UNESCO · Karnataka",
      title: "Hampi — the stone empire of Vijayanagara",
      body: "Walk through a 14th-century capital scattered across a landscape of boulders, temples and royal enclosures — one of India's most cinematic ruins.",
    },
    {
      slotKey: "destRajasthan",
      realPhoto: realSecondStory,
      image: destRajasthan,
      eyebrow: "Living Heritage · India",
      title: "Sacred stone & living craftsmanship across India",
      body: "Ancient stone colonnades, carved temple chariots, and sunlit sanctuaries where centuries-old artistry still breathes.",
    },
  ];
  return (
    <section className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8">
      <SectionHeader
        eyebrow="Culture & Heritage"
        title="Stories carved in stone and song"
        subtitle="From UNESCO monuments to living traditions — India's heritage, told with depth."
      />
      <div className="mt-16 flex flex-col gap-16">
        {stories.map((s, i) => (
          <article
            key={s.title}
            className={`grid gap-10 lg:grid-cols-2 lg:items-center ${
              i % 2 === 1 ? "lg:[&>div:first-child]:order-2" : ""
            }`}
          >
            <div className="img-zoom overflow-hidden rounded-lg shadow-md">
              <SmartImage
                slotKey={s.slotKey}
                publicUrl={slotAssignments[s.slotKey]?.publicUrl ?? s.realPhoto?.publicUrl}
                driveFileId={slotAssignments[s.slotKey]?.fileId ?? s.realPhoto?.driveFileId}
                fallbackSrc={s.image}
                alt={s.title}
                loading="lazy"
                width={1000}
                height={800}
                className="aspect-[5/4] h-full w-full object-cover"
              />
            </div>
            <div>
              <p className="text-overline text-secondary">{s.eyebrow}</p>
              <h3 className="text-h1 mt-3 text-foreground">{s.title}</h3>
              <p className="text-body-lg mt-4 text-muted-foreground">{s.body}</p>
              <Button asChild variant="outline" className="mt-6">
                <Link to="/blogs">
                  Read the story <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/* ─────────────── TEMPLE CIRCUIT ─────────────── */
function TempleCircuit() {
  const { photos, slotAssignments } = useDriveMedia();
  const realMiddleTemple = !slotAssignments.destVaranasi
    ? pickRealPhotoFallback(
        photos,
        ["shrine", "temple", "nandi", "fountain", "monastery"],
        new Set(
          [
            slotAssignments.destTemple?.publicUrl,
            slotAssignments.heritageHampi?.publicUrl,
          ].filter((v): v is string => Boolean(v))
        )
      )
    : undefined;
  const temples: Array<{
    slotKey: WebsiteImageSlotKey;
    realPhoto?: UnifiedPhoto;
    image: string;
    title: string;
    location: string;
    season: string;
    note: string;
  }> = [
    { slotKey: "destTemple", image: destTemple, title: "Meenakshi Amman", location: "Madurai, Tamil Nadu", season: "Nov – Feb", note: "Dravidian gopurams from the 6th century." },
    {
      slotKey: "destVaranasi",
      realPhoto: realMiddleTemple,
      image: destVaranasi,
      title: realMiddleTemple ? stripFileExt(realMiddleTemple.identifiedTitle || realMiddleTemple.name) : "Kashi Vishwanath",
      location: realMiddleTemple?.aiLocation || "Varanasi, UP",
      season: "Oct – Mar",
      note: realMiddleTemple?.aiSummary || "Jyotirlinga on the western bank of the Ganges.",
    },
    { slotKey: "heritageHampi", image: heritageHampi, title: "Virupaksha Temple", location: "Hampi, Karnataka", season: "Oct – Feb", note: "Continuously worshipped since the 7th century." },
  ];
  return (
    <section className="bg-sand py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          eyebrow="Religious Tourism"
          title="Pilgrimage circuits of India"
          subtitle="From Char Dham to the Jyotirlingas — travel the spiritual geography of the subcontinent."
        />
        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {temples.map((t) => (
            <article key={t.title} className="surface-card hover-lift overflow-hidden">
              <div className="img-zoom aspect-[4/3]">
                <SmartImage
                  slotKey={t.slotKey}
                  publicUrl={slotAssignments[t.slotKey]?.publicUrl ?? t.realPhoto?.publicUrl}
                  driveFileId={slotAssignments[t.slotKey]?.fileId ?? t.realPhoto?.driveFileId}
                  fallbackSrc={t.image}
                  alt={t.title}
                  loading="lazy"
                  width={800}
                  height={600}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="p-6">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5" /> {t.location}
                </p>
                <h3 className="text-h4 mt-2 text-foreground line-clamp-1">{t.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground line-clamp-2">{t.note}</p>
                <div className="mt-4 flex items-center justify-between border-t border-border pt-4 text-xs">
                  <span className="text-muted-foreground">
                    Best season · <span className="font-medium text-foreground">{t.season}</span>
                  </span>
                  <Button asChild variant="ghost" size="sm" className="text-primary hover:text-primary">
                    <Link to="/gallery">
                      Plan visit <ChevronRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ─────────────── SPORTS / ADVENTURE ─────────────── */
function SportsAdventure() {
  const { photos, slotAssignments } = useDriveMedia();
  const realAdventureBg = !slotAssignments.destHimalaya
    ? pickRealPhotoFallback(photos, ["himalaya", "snow", "mountain", "peak"])
    : undefined;
  const activities = [
    { icon: Mountain, title: "Himalayan Trekking", meta: "Uttarakhand · Himachal · Ladakh" },
    { icon: Ship, title: "River Rafting", meta: "Rishikesh · Zanskar · Teesta" },
    { icon: TrendingUp, title: "Snow Skiing", meta: "Auli · Gulmarg · Manali" },
    { icon: Award, title: "National Sports Venues", meta: "Cricket · Football · Athletics" },
  ];
  return (
    <section className="relative overflow-hidden bg-charcoal py-24 text-primary-foreground">
      <SmartImage
        slotKey="destHimalaya"
        publicUrl={slotAssignments.destHimalaya?.publicUrl ?? realAdventureBg?.publicUrl}
        driveFileId={slotAssignments.destHimalaya?.fileId ?? realAdventureBg?.driveFileId}
        fallbackSrc={destHimalaya}
        alt=""
        aria-hidden
        className="absolute inset-0 h-full w-full object-cover opacity-25"
      />
      <div className="absolute inset-0 bg-gradient-to-br from-charcoal via-charcoal/95 to-royal-900/80" />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          eyebrow="Adventure & Sports"
          title="India, off the beaten path"
          subtitle="Chase altitude, whitewater and adrenaline — safely, with certified operators."
          light
        />
        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {activities.map((a) => (
            <article
              key={a.title}
              className="hover-lift rounded-lg border border-white/10 bg-white/5 p-6 backdrop-blur-sm"
            >
              <span className="grid h-11 w-11 place-items-center rounded-md bg-gradient-sunset text-accent-foreground shadow-sm">
                <a.icon className="h-5 w-5" />
              </span>
              <h3 className="text-h4 mt-5">{a.title}</h3>
              <p className="mt-1 text-sm text-primary-foreground/70">{a.meta}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ─────────────── FOOD JOURNEY ─────────────── */
function FoodJourney() {
  const dishes: Array<{
    slotKey: WebsiteImageSlotKey;
    image: string;
    name: string;
    state: string;
    desc: string;
  }> = [
    { slotKey: "foodThali", image: foodThali, name: "South Indian Thali", state: "Tamil Nadu", desc: "Banana-leaf feast of sambar, rasam and heritage curries." },
    { slotKey: "foodChaat", image: foodChaat, name: "Old Delhi Chaat", state: "Delhi", desc: "Golgappa, aloo tikki and papdi from Chandni Chowk gullies." },
    { slotKey: "destFood", image: destFood, name: "Regional Street Food", state: "Pan-India", desc: "From vada pav to litti chokha — India on a plate." },
  ];
  return (
    <section className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8">
      <SectionHeader
        eyebrow="Local Food Discovery"
        title="Follow the flavour trail"
        subtitle="Regional cuisines mapped by locals — the way you'd eat if you lived there."
        icon={UtensilsCrossed}
      />
      <div className="mt-14 grid gap-6 md:grid-cols-3">
        {dishes.map((d) => (
          <article key={d.name} className="surface-card hover-lift overflow-hidden">
            <div className="img-zoom aspect-[4/3]">
              <SmartImage
                slotKey={d.slotKey}
                fallbackSrc={d.image}
                alt={d.name}
                loading="lazy"
                width={800}
                height={600}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="p-6">
              <Badge className="bg-sunset-100 text-sunset-700 hover:bg-sunset-100">{d.state}</Badge>
              <h3 className="text-h3 mt-3 text-foreground">{d.name}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{d.desc}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/* ─────────────── CONNECTIVITY ─────────────── */
function Connectivity() {
  const modes = [
    { icon: PlaneTakeoff, title: "Flights", meta: "150+ airports, all major carriers" },
    { icon: Train, title: "Railways", meta: "IRCTC-integrated bookings" },
    { icon: Building2, title: "Roads", meta: "NH corridors & luxury coaches" },
    { icon: Ship, title: "Waterways", meta: "Cruises on Ganga, Brahmaputra & Kerala" },
  ];
  return (
    <section className="bg-royal-50/60 py-24">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:px-8">
        <div>
          <SectionHeader
            eyebrow="Travel Connectivity"
            title="Getting there is half the story"
            subtitle="Compare flights, trains, roads and waterways — plan the whole journey in one place."
          />
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {modes.map((m) => (
              <div key={m.title} className="surface-card flex items-start gap-3 p-5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-royal-100 text-royal-700">
                  <m.icon className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-h4 text-foreground">{m.title}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">{m.meta}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="surface-card relative aspect-[4/3] overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-royal-700 via-royal-600 to-emerald-700" />
          <div className="absolute inset-0 opacity-30 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:16px_16px]" />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-8 text-center text-primary-foreground">
            <MapPin className="h-10 w-10 text-sunset-300" />
            <p className="text-overline text-sunset-200">Interactive India Map</p>
            <p className="text-h3 max-w-xs">Tap any state to see routes, airports and stations.</p>
            <Button variant="hero" size="lg" className="mt-4">
              Open Route Explorer
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ─────────────── TRAINING CENTER ─────────────── */
function TrainingCenter() {
  const { photos, slotAssignments } = useDriveMedia();
  const realTrainingPhoto = !slotAssignments.destVaranasi
    ? pickRealPhotoFallback(photos, ["ganga", "rishikesh", "monastery", "temple"])
    : undefined;
  const modules = [
    { icon: Play, title: "Video Lessons", meta: "80+ hours from certified guides" },
    { icon: BookOpen, title: "Travel Guides", meta: "Region-wise reading library" },
    { icon: Sparkles, title: "Interactive Modules", meta: "Culture, safety & etiquette quizzes" },
    { icon: Award, title: "Certificates", meta: "Ministry-recognised completion badges" },
  ];
  return (
    <section className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8">
      <div className="grid gap-12 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div className="surface-card relative overflow-hidden">
          <SmartImage
            slotKey="destVaranasi"
            publicUrl={slotAssignments.destVaranasi?.publicUrl ?? realTrainingPhoto?.publicUrl}
            driveFileId={slotAssignments.destVaranasi?.fileId ?? realTrainingPhoto?.driveFileId}
            fallbackSrc={destVaranasi}
            alt="Training center classroom on Indian culture"
            loading="lazy"
            width={1000}
            height={800}
            className="aspect-[5/4] h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-charcoal/85 via-charcoal/30 to-transparent" />
          <div className="absolute bottom-6 left-6 right-6 flex flex-wrap items-center gap-4">
            <div className="rounded-md bg-white/95 px-4 py-3 text-xs shadow-md">
              <p className="text-muted-foreground">Course progress</p>
              <div className="mt-2 flex items-center gap-3">
                <div className="h-1.5 w-40 overflow-hidden rounded-full bg-muted">
                  <div className="h-full w-2/3 rounded-full bg-gradient-sunset" />
                </div>
                <span className="font-semibold text-foreground">67%</span>
              </div>
            </div>
            <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
              <Award className="mr-1 h-3 w-3" /> Certified Guide Program
            </Badge>
          </div>
        </div>
        <div>
          <SectionHeader
            eyebrow="Online Guide & Training"
            title="Learn India before you travel it"
            subtitle="Bite-sized courses from historians, chefs and local guides — free to start."
          />
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {modules.map((m) => (
              <div key={m.title} className="rounded-md border border-border bg-card p-5">
                <span className="grid h-10 w-10 place-items-center rounded-md bg-emerald-50 text-emerald-700">
                  <m.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-sm font-semibold text-foreground">{m.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">{m.meta}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 flex gap-3">
            <Button variant="default">Browse courses</Button>
            <Button variant="ghost" className="text-primary hover:text-primary">
              For educators <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ─────────────── BANKING PARTNERS ─────────────── */
function BankingPartners() {
  const offers = [
    { icon: CreditCard, title: "No-cost EMI", body: "0% EMI up to 12 months on partner credit cards.", partner: "HDFC · ICICI · SBI" },
    { icon: Wallet, title: "5% Cashback", body: "Instant cashback on domestic bookings above ₹15,000.", partner: "Axis Bank" },
    { icon: DollarSign, title: "Forex made easy", body: "Zero-margin forex cards for international travellers.", partner: "IndusInd · Kotak" },
  ];
  return (
    <section className="bg-sand-deep py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          eyebrow="Banking Partners"
          title="Travel more, pay smarter"
          subtitle="Exclusive offers from India's trusted banks — vetted and transparent."
        />
        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {offers.map((o) => (
            <article key={o.title} className="surface-card hover-lift p-6">
              <span className="grid h-11 w-11 place-items-center rounded-md bg-gradient-royal text-primary-foreground shadow-sm">
                <o.icon className="h-5 w-5" />
              </span>
              <h3 className="text-h4 mt-5 text-foreground">{o.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{o.body}</p>
              <p className="mt-4 border-t border-border pt-4 text-xs text-muted-foreground">
                Partners · <span className="font-medium text-foreground">{o.partner}</span>
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ─────────────── TESTIMONIALS ─────────────── */
function Testimonials() {
  const { data: reviews = [] } = useQuery({
    queryKey: ["reviews"],
    queryFn: getReviews,
  });
  const [showAll, setShowAll] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<{
    photo: ReviewPhoto;
    author: string;
    target: string;
  } | null>(null);

  const visibleReviews = showAll ? reviews : reviews.slice(0, 6);
  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : "4.8";

  return (
    <section className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8">
      <SectionHeader
        eyebrow="Verified Traveller Experiences"
        title="Real journeys, rated by travellers"
        subtitle={`${avgRating} average rating across ${reviews.length || 8} photo-backed trips.`}
        action={
          <Button asChild variant="outline">
            <Link to="/reviews/new">
              Share your experience <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        }
      />
      <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {visibleReviews.map((q) => {
          const tripPhotos = q.photos ?? [];
          return (
            <article key={q.id} className="surface-card hover-lift flex flex-col overflow-hidden">
              {tripPhotos.length > 0 && (
                <div
                  className={`grid gap-0.5 bg-border ${
                    tripPhotos.length > 1 ? "grid-cols-2" : "grid-cols-1"
                  }`}
                >
                  {tripPhotos.slice(0, 2).map((p, idx) => (
                    <button
                      key={`${q.id}-${idx}`}
                      type="button"
                      onClick={() =>
                        setPreviewPhoto({ photo: p, author: q.author, target: q.target })
                      }
                      className="group relative aspect-[4/3] overflow-hidden bg-muted text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      title={p.title}
                    >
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
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-1 flex-col gap-4 p-6">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1" aria-label={`${q.rating} out of 5 stars`}>
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`h-4 w-4 ${
                          i < q.rating ? "fill-accent text-accent" : "text-muted-foreground/30"
                        }`}
                      />
                    ))}
                    <span className="ml-1.5 text-xs font-semibold text-foreground tabular-nums">
                      {q.rating.toFixed(1)}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">{q.date}</span>
                </div>

                <p className="text-sm leading-relaxed text-foreground">"{q.excerpt}"</p>

                <div className="mt-auto flex items-center gap-3 border-t border-border pt-4">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-royal font-display text-xs font-semibold text-primary-foreground">
                    {q.initials}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {q.author}
                      {q.city ? (
                        <span className="font-normal text-muted-foreground"> · {q.city}</span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{q.target}</p>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {reviews.length > 6 && (
        <div className="mt-8 text-center">
          <Button variant="outline" onClick={() => setShowAll((v) => !v)}>
            {showAll ? "Show fewer reviews" : `Show all ${reviews.length} reviews`}
          </Button>
        </div>
      )}

      {previewPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewPhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-3xl overflow-hidden rounded-xl border border-white/15 bg-charcoal text-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{previewPhoto.photo.title}</p>
                <p className="text-xs text-white/70">
                  Shared by {previewPhoto.author} · {previewPhoto.target}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                aria-label="Close photo"
                className="grid h-8 w-8 place-items-center rounded-full bg-white/10 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex max-h-[75vh] items-center justify-center bg-black p-2">
              <img
                src={resolveSiteImageUrl(previewPhoto.photo.url, "heroTaj")}
                alt={previewPhoto.photo.title}
                onError={(e) => {
                  e.currentTarget.src = heroTaj;
                }}
                className="max-h-[70vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/* ─────────────── BLOGS ─────────────── */
function BlogsSection() {
  const { data: blogs = [] } = useQuery({
    queryKey: ["blogs"],
    queryFn: getBlogs,
  });

  const featuredPosts = blogs.slice(0, 3);

  return (
    <section className="bg-sand py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          eyebrow="Travel Stories"
          title="From our journal"
          subtitle="Short field notes and real travel photos from journeys across India."
          action={
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link to="/blogs">
                  All {blogs.length} stories <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild variant="ghost">
                <Link to="/gallery">Photo Galleries</Link>
              </Button>
            </div>
          }
        />
        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {featuredPosts.map((p) => (
            <Link
              key={p.slug}
              to={`/blogs/${p.slug}`}
              className="surface-card hover-lift group block overflow-hidden"
            >
              <div className="img-zoom aspect-[16/10] bg-muted">
                <img
                  src={resolveSiteImageUrl(p.webImage || p.image, "heroTaj")}
                  alt={p.title}
                  loading="lazy"
                  onError={(e) => {
                    handleWebpWithOriginalFallback(e.currentTarget, p.image, "heroTaj");
                  }}
                  className={`h-full w-full object-cover ${
                    p.orientation === "portrait" ? "object-top" : "object-center"
                  }`}
                />
              </div>
              <div className="p-6">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-secondary">{p.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{p.read} min read</span>
                </div>
                <h3 className="text-h4 mt-2.5 text-foreground">{p.title}</h3>
                {p.excerpt && (
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground line-clamp-2">
                    {p.excerpt}
                  </p>
                )}
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary">
                  Read story <ChevronRight className="h-4 w-4" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ─────────────── NEWSLETTER ─────────────── */
function Newsletter() {
  const { photos, slotAssignments } = useDriveMedia();
  const realNewsletterBg = !slotAssignments.newsletterBg
    ? pickRealPhotoFallback(photos, ["sunset", "valley", "mountain", "tulip", "lake"])
    : undefined;
  return (
    <section className="relative overflow-hidden">
      <SmartImage
        slotKey="newsletterBg"
        publicUrl={slotAssignments.newsletterBg?.publicUrl ?? realNewsletterBg?.publicUrl}
        driveFileId={slotAssignments.newsletterBg?.fileId ?? realNewsletterBg?.driveFileId}
        fallbackSrc={newsletterBg}
        alt=""
        aria-hidden
        className="absolute inset-0 h-full w-full object-cover"
      />
      <div className="absolute inset-0 bg-gradient-to-br from-charcoal/90 via-royal-900/85 to-charcoal/90" />
      <div className="relative mx-auto max-w-4xl px-4 py-24 text-center sm:px-6 lg:px-8">
        <p className="text-overline text-sunset-200">Newsletter</p>
        <h2 className="text-hero mt-3 text-primary-foreground">
          One inspiring India story, every week.
        </h2>
        <p className="text-body-lg mx-auto mt-4 max-w-xl text-primary-foreground/80">
          Get destination guides, cultural essays and offers from verified travel partners —
          straight to your inbox.
        </p>
        <form
          onSubmit={(e) => e.preventDefault()}
          className="mx-auto mt-8 flex max-w-lg flex-col gap-3 sm:flex-row"
        >
          <Input
            type="email"
            required
            placeholder="you@email.com"
            className="h-12 flex-1 border-white/20 bg-white/95 text-foreground placeholder:text-muted-foreground"
          />
          <Button type="submit" variant="hero" size="lg">
            Subscribe
          </Button>
        </form>
        <p className="mt-4 text-xs text-primary-foreground/60">
          No spam. Unsubscribe anytime. Read our privacy policy.
        </p>
      </div>
    </section>
  );
}

/* ─────────────── SHARED SECTION HEADER ─────────────── */
function SectionHeader({
  eyebrow,
  title,
  subtitle,
  action,
  icon: Icon,
  light,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  icon?: React.ElementType;
  light?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-6">
      <div className="max-w-2xl">
        <p
          className={`text-overline flex items-center gap-2 ${
            light ? "text-sunset-200" : "text-secondary"
          }`}
        >
          {Icon && <Icon className="h-4 w-4" />} {eyebrow}
        </p>
        <h2
          className={`text-h1 mt-3 ${light ? "text-primary-foreground" : "text-foreground"}`}
        >
          {title}
        </h2>
        {subtitle && (
          <p
            className={`text-body-lg mt-3 ${
              light ? "text-primary-foreground/75" : "text-muted-foreground"
            }`}
          >
            {subtitle}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}
