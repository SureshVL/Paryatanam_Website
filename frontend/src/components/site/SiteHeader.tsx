import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, ChevronDown, Compass, Heart, Menu, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const primaryNavLinks = [
  { label: "Home", to: "/" as const },
  { label: "AI Planner", to: "/ai-planner" as const },
  { label: "Destinations", to: "/destinations" as const },
  { label: "Packages", to: "/packages" as const },
  { label: "Blogs", to: "/blogs" as const },
  { label: "Dashboard", to: "/dashboard" as const },
  { label: "Admin", to: "/admin" as const },
];

const exploreLinks = [
  { label: "Photo Galleries", to: "/gallery" as const },
  { label: "Real Photos (Drive)", to: "/drive-photos" as const },
  { label: "States", to: "/states" as const },
  { label: "Temples", to: "/temples" as const },
  { label: "Heritage", to: "/heritage" as const },
  { label: "Festivals", to: "/festivals" as const },
  { label: "Food", to: "/food" as const },
  { label: "Map", to: "/map" as const },
];

const moreLinks = [
  { label: "Sports", to: "/sports" as const },
  { label: "Students", to: "/students" as const },
  { label: "Government", to: "/government" as const },
];

const mobileNavLinks = [...primaryNavLinks, ...exploreLinks, ...moreLinks];

interface SiteHeaderProps {
  transparentOnTop?: boolean;
}

export function SiteHeader({ transparentOnTop = false }: SiteHeaderProps) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (!transparentOnTop) return;
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [transparentOnTop]);

  const transparent = transparentOnTop && !scrolled;

  return (
    <header
      className={cn(
        "sticky top-0 z-50 transition-colors duration-300",
        transparent
          ? "border-b border-transparent bg-transparent"
          : "border-b border-border bg-background/90 backdrop-blur-md shadow-xs",
      )}
    >
      <div
        className={cn(
          "mx-auto flex max-w-[1560px] items-center gap-4 px-4 py-3 sm:px-6 lg:px-8",
          transparent && "text-primary-foreground",
        )}
      >
        <Link to="/" className="flex w-[210px] shrink-0 items-center gap-2.5">
          <span
            className={cn(
              "grid h-10 w-10 shrink-0 place-items-center rounded-md shadow-sm",
              transparent ? "bg-gradient-sunset text-accent-foreground" : "bg-gradient-royal text-primary-foreground",
            )}
          >
            <Compass className="h-5 w-5" />
          </span>
          <span className="min-w-0 leading-none">
            <span
              className={cn(
                "block truncate font-display text-sm font-semibold leading-tight 2xl:text-base",
                transparent ? "text-primary-foreground" : "text-foreground",
              )}
            >
              Paryatanam Bharati
            </span>
            <span
              className={cn(
                "text-overline block truncate text-[9px] 2xl:text-[10px]",
                transparent ? "text-primary-foreground/70" : "text-muted-foreground",
              )}
            >
              Incredible India, Digitally
            </span>
          </span>
        </Link>

        <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
          <nav className="hidden min-w-0 flex-1 items-center justify-center gap-1 xl:flex" aria-label="Main">
            {primaryNavLinks.map((l) => (
              <Link
                key={l.label}
                to={l.to}
                className={cn(
                  "whitespace-nowrap rounded-sm px-2.5 py-2 text-sm font-medium transition-colors",
                  transparent
                    ? "text-primary-foreground/85 hover:text-primary-foreground"
                    : "text-muted-foreground hover:text-primary",
                )}
              >
                {l.label}
              </Link>
            ))}
            <NavDropdown label="Explore" links={exploreLinks} transparent={transparent} />
            <NavDropdown label="More" links={moreLinks} transparent={transparent} />
          </nav>

          <div className="hidden shrink-0 items-center gap-0.5 lg:flex">
            <IconAction transparent={transparent} label="Search" to="/search">
              <Search className="h-5 w-5" />
            </IconAction>
            <IconAction transparent={transparent} label="Wishlist" to="/wishlist">
              <Heart className="h-5 w-5" />
            </IconAction>
            <IconAction transparent={transparent} label="Notifications" to="/notifications">
              <Bell className="h-5 w-5" />
            </IconAction>
            <Button
              asChild
              variant="ghost"
              size="icon"
              aria-label="Profile"
              className={cn(
                "h-10 w-10 rounded-full p-0",
                transparent
                  ? "text-primary-foreground hover:bg-white/10 hover:text-primary-foreground"
                  : "text-muted-foreground hover:text-primary",
              )}
            >
              <Link to="/profile">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  AS
                </span>
              </Link>
            </Button>
          </div>

          <Button asChild variant="ghost" size="sm" className={cn("ml-1 hidden shrink-0 md:inline-flex", transparent && "text-primary-foreground hover:bg-white/10 hover:text-primary-foreground")}>
            <Link to="/auth/login">Sign in</Link>
          </Button>
          <Button asChild variant="hero" size="default" className="ml-1 hidden shrink-0 md:inline-flex">
            <Link to="/ai-planner">Plan My Trip</Link>
          </Button>

          <Sheet>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  "min-h-11 min-w-11 xl:hidden",
                  transparent && "text-primary-foreground hover:bg-white/10 hover:text-primary-foreground",
                )}
                aria-label="Open menu"
              >
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="right">
              <SheetHeader>
                <SheetTitle className="font-display">Paryatanam Bharati</SheetTitle>
              </SheetHeader>
              <nav className="mt-6 flex flex-col gap-1 px-4" aria-label="Mobile">
                {mobileNavLinks.map((l) => (
                  <Link
                    key={l.label}
                    to={l.to}
                    className="rounded-sm px-3 py-3 text-base font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    {l.label}
                  </Link>
                ))}
                <Button asChild variant="hero" className="mt-4">
                  <Link to="/ai-planner">Plan My Trip</Link>
                </Button>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}

function NavDropdown({
  label,
  links,
  transparent,
}: {
  label: string;
  links: Array<{ label: string; to: string }>;
  transparent: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex items-center gap-1 rounded-sm px-2.5 py-2 text-sm font-medium transition-colors",
            transparent
              ? "text-primary-foreground/85 hover:text-primary-foreground"
              : "text-muted-foreground hover:text-primary",
          )}
        >
          {label}
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="min-w-44">
        {links.map((link) => (
          <DropdownMenuItem key={link.to} asChild>
            <Link to={link.to}>{link.label}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function IconAction({
  children,
  label,
  transparent,
  to,
}: {
  children: React.ReactNode;
  label: string;
  transparent: boolean;
  to?: string;
}) {
  const cls = cn(
    "h-10 w-10",
    transparent
      ? "text-primary-foreground/90 hover:bg-white/10 hover:text-primary-foreground"
      : "text-muted-foreground hover:text-primary",
  );
  if (to) {
    return (
      <Button asChild variant="ghost" size="icon" aria-label={label} className={cls}>
        <Link to={to}>{children}</Link>
      </Button>
    );
  }
  return (
    <Button variant="ghost" size="icon" aria-label={label} className={cls}>
      {children}
    </Button>
  );
}
