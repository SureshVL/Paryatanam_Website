import { useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  Castle,
  Check,
  ChevronRight,
  Church,
  Clock,
  Compass,
  ExternalLink,
  Hotel,
  Layers,
  Loader2,
  Navigation,
  Plane,
  Route as RouteIcon,
  Search,
  Train,
  Utensils,
} from "lucide-react";
import { PageShell } from "@/components/site/PageShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

declare global {
  interface Window {
    L?: any;
  }
}

export const Route = { component: MapPage };

const leafletCss = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const leafletJs = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";

const layers = [
  { id: "heritage", label: "Heritage", icon: Castle, tone: "bg-primary text-primary-foreground" },
  { id: "temples", label: "Temples", icon: Church, tone: "bg-accent text-accent-foreground" },
  { id: "food", label: "Food", icon: Utensils, tone: "bg-secondary text-secondary-foreground" },
  { id: "stays", label: "Stays", icon: Hotel, tone: "bg-royal-100 text-primary" },
];

const places = [
  { id: "delhi", name: "Delhi", kind: "Red Fort + food lanes", layer: "heritage", icon: Castle, lat: 28.6562, lng: 77.241, days: 1, time: "Start", mode: "Rail", distance: "0 km" },
  { id: "agra", name: "Agra", kind: "Taj Mahal", layer: "heritage", icon: Building2, lat: 27.1751, lng: 78.0421, days: 1, time: "1h 50m", mode: "Rail", distance: "188 km" },
  { id: "jaipur", name: "Jaipur", kind: "Amber Fort + old city", layer: "heritage", icon: Castle, lat: 26.9239, lng: 75.8267, days: 2, time: "4h 15m", mode: "Road", distance: "239 km" },
  { id: "varanasi", name: "Varanasi", kind: "Ghats + Kashi Vishwanath", layer: "temples", icon: Church, lat: 25.3069, lng: 83.0107, days: 2, time: "1h 30m", mode: "Flight", distance: "850 km" },
  { id: "hampi", name: "Hampi", kind: "Vijayanagara ruins", layer: "heritage", icon: Castle, lat: 15.335, lng: 76.46, days: 2, time: "7h 10m", mode: "Rail", distance: "1,540 km" },
  { id: "kochi", name: "Kochi", kind: "Fort Kochi food walk", layer: "food", icon: Utensils, lat: 9.9656, lng: 76.242, days: 2, time: "9h 25m", mode: "Rail", distance: "560 km" },
  { id: "goa", name: "Goa", kind: "Beach stays", layer: "stays", icon: Hotel, lat: 15.2993, lng: 74.124, days: 2, time: "6h 20m", mode: "Road", distance: "330 km" },
];

const defaultRoute = ["delhi", "agra", "jaipur", "varanasi"];

const modeIcons = {
  Rail: Train,
  Road: Navigation,
  Flight: Plane,
};

function MapPage() {
  const [activeLayers, setActiveLayers] = useState(() => new Set(layers.map((layer) => layer.id)));
  const [route, setRoute] = useState(defaultRoute);
  const [selectedId, setSelectedId] = useState("agra");
  const [routeMode, setRouteMode] = useState<"fastest" | "scenic" | "budget">("scenic");
  const [leafletReady, setLeafletReady] = useState(false);
  const mapEl = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markerLayerRef = useRef<any>(null);
  const routeLayerRef = useRef<any>(null);

  const visiblePlaces = useMemo(() => places.filter((place) => activeLayers.has(place.layer)), [activeLayers]);
  const routePlaces = route.map((id) => places.find((place) => place.id === id)).filter(Boolean) as typeof places;
  const selected = places.find((place) => place.id === selectedId) ?? places[1];

  useEffect(() => {
    if (!document.querySelector(`link[href="${leafletCss}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = leafletCss;
      document.head.appendChild(link);
    }
    if (window.L) {
      setLeafletReady(true);
      return;
    }
    const script = document.createElement("script");
    script.src = leafletJs;
    script.async = true;
    script.onload = () => setLeafletReady(true);
    document.body.appendChild(script);
  }, []);

  useEffect(() => {
    if (!leafletReady || !mapEl.current || mapRef.current) return;
    const L = window.L;
    const map = L.map(mapEl.current, { zoomControl: true, scrollWheelZoom: true }).setView([22.5, 79], 5);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 18,
    }).addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
  }, [leafletReady]);

  useEffect(() => {
    if (!leafletReady || !mapRef.current || !markerLayerRef.current || !routeLayerRef.current) return;
    const L = window.L;
    markerLayerRef.current.clearLayers();
    routeLayerRef.current.clearLayers();

    const routeLatLngs = routePlaces.map((place) => [place.lat, place.lng]);
    if (routeLatLngs.length > 1) {
      L.polyline(routeLatLngs, {
        color: "#1f4596",
        weight: 4,
        opacity: 0.85,
        dashArray: routeMode === "fastest" ? undefined : routeMode === "budget" ? "3 8" : "10 8",
      }).addTo(routeLayerRef.current);
      L.polyline(routeLatLngs, {
        color: "#ffffff",
        weight: 8,
        opacity: 0.35,
      }).addTo(routeLayerRef.current);
    }

    visiblePlaces.forEach((place) => {
      const inRoute = route.includes(place.id);
      const icon = L.divIcon({
        className: "",
        html: `<button class="grid h-11 w-11 place-items-center rounded-full border-2 border-white ${inRoute ? "bg-primary text-primary-foreground" : "bg-background text-primary"} shadow-lg"><span class="text-xs font-bold">${place.name.slice(0, 2).toUpperCase()}</span></button>`,
        iconSize: [44, 44],
        iconAnchor: [22, 22],
      });
      const marker = L.marker([place.lat, place.lng], { icon }).addTo(markerLayerRef.current);
      marker.bindTooltip(`<strong>${place.name}</strong><br/>${place.kind}`, { direction: "top", offset: [0, -18] });
      marker.on("click", () => {
        setSelectedId(place.id);
        setRoute((current) => (current.includes(place.id) ? current.filter((id) => id !== place.id) : [...current, place.id]));
      });
    });
  }, [activeLayers, leafletReady, route, routeMode, routePlaces, visiblePlaces]);

  function toggleRouteStop(id: string) {
    setSelectedId(id);
    setRoute((current) => (current.includes(id) ? current.filter((stop) => stop !== id) : [...current, id]));
  }

  return (
    <PageShell>
      <section className="border-b border-border bg-background">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-5 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div>
            <Badge className="bg-primary text-primary-foreground hover:bg-primary">
              <Compass className="mr-1 h-3.5 w-3.5" /> Leaflet route planner
            </Badge>
            <h1 className="mt-2 font-display text-4xl font-semibold tracking-normal text-foreground lg:text-5xl">
              Real map, real route stops
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Click markers to add or remove stops. The route line updates across real locations on OpenStreetMap tiles.
            </p>
          </div>
          <div className="flex rounded-md border border-border bg-muted/40 p-1">
            {(["fastest", "scenic", "budget"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setRouteMode(item)}
                className={cn(
                  "rounded-sm px-4 py-2 text-sm font-medium capitalize transition-colors",
                  routeMode === item ? "bg-background text-primary shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1600px] gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[300px_1fr_360px] lg:px-8">
        <aside className="space-y-4">
          <div className="surface-card p-5">
            <p className="text-overline text-primary">Find a place</p>
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input className="h-11 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm" placeholder="Search Agra, Hampi..." />
            </div>
          </div>

          <div className="surface-card p-5">
            <p className="text-overline text-primary">Layers</p>
            <div className="mt-3 space-y-2">
              {layers.map((layer) => (
                <label key={layer.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-sand-deep">
                  <Checkbox
                    checked={activeLayers.has(layer.id)}
                    onCheckedChange={(checked) => {
                      setActiveLayers((prev) => {
                        const next = new Set(prev);
                        if (checked) next.add(layer.id);
                        else next.delete(layer.id);
                        return next;
                      });
                    }}
                  />
                  <span className={cn("grid h-8 w-8 place-items-center rounded-md", layer.tone)}>
                    <layer.icon className="h-4 w-4" />
                  </span>
                  {layer.label}
                </label>
              ))}
            </div>
          </div>

          <div className="surface-card p-5">
            <div className="flex items-center justify-between">
              <p className="text-overline text-primary">Route stops</p>
              <span className="text-xs text-muted-foreground">{route.length} selected</span>
            </div>
            <div className="mt-3 space-y-2">
              {routePlaces.map((place, index) => (
                <button key={place.id} type="button" onClick={() => setSelectedId(place.id)} className="flex w-full items-center gap-3 rounded-md border border-border bg-background p-3 text-left text-sm hover:border-primary/50">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{index + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{place.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{place.kind}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              ))}
            </div>
            <Button variant="hero" className="mt-4 w-full">
              <RouteIcon className="h-4 w-4" /> Optimize {routeMode} route
            </Button>
          </div>
        </aside>

        <div className="surface-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Layers className="h-4 w-4 text-primary" /> OpenStreetMap + route overlay
            </div>
          </div>
          <div className="relative min-h-[680px]">
            {!leafletReady && (
              <div className="absolute inset-0 z-10 grid place-items-center bg-sand-deep text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading Leaflet map...</span>
              </div>
            )}
            <div ref={mapEl} className="h-[680px] w-full" />
          </div>
        </div>

        <aside className="space-y-4">
          <div className="surface-card overflow-hidden">
            <div className="bg-gradient-royal p-5 text-primary-foreground">
              <p className="text-overline opacity-80">Selected stop</p>
              <h2 className="mt-1 font-display text-3xl font-semibold">{selected.name}</h2>
              <p className="mt-1 text-sm opacity-85">{selected.kind}</p>
            </div>
            <div className="grid grid-cols-3 gap-3 p-5 text-center text-sm">
              <Info label="Days" value={`${selected.days}`} />
              <Info label="Travel" value={selected.time} />
              <Info label="Distance" value={selected.distance} />
            </div>
            <div className="px-5 pb-5">
              <Button variant={route.includes(selected.id) ? "outline" : "hero"} className="w-full" onClick={() => toggleRouteStop(selected.id)}>
                {route.includes(selected.id) ? "Remove from route" : "Add to route"}
              </Button>
            </div>
          </div>

          <div className="surface-card p-5">
            <p className="text-overline text-primary">Travel legs</p>
            <div className="mt-4 space-y-3">
              {routePlaces.slice(1).map((place, index) => {
                const ModeIcon = modeIcons[place.mode as keyof typeof modeIcons] ?? Navigation;
                const from = routePlaces[index];
                return (
                  <div key={place.id} className="rounded-md border border-border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold">{from.name} → {place.name}</p>
                      <ModeIcon className="h-4 w-4 text-primary" />
                    </div>
                    <div className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {place.time}</span>
                      <span>{place.distance}</span>
                      <span>{place.mode}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </section>
    </PageShell>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border p-3">
      <p className="text-overline text-muted-foreground">{label}</p>
      <p className="mt-1 font-semibold">{value}</p>
    </div>
  );
}
