import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminCollection } from "@/lib/api";
import { EntityManager, StatusBadge, type Column } from "@/components/admin/EntityManager";
import { UtensilsCrossed, Star } from "lucide-react";

export const Route = { component: FoodPage };

type Dish = { id: number; name: string; cuisine: string; city: string; restaurant: string; rating: number; status: "Published" | "Draft" | "Featured" };

const columns: Column<Dish>[] = [
  { key: "name", header: "Dish", render: (d) => (
    <div className="flex items-center gap-3">
      <div className="grid h-10 w-10 place-items-center rounded-md bg-accent/10 text-accent"><UtensilsCrossed className="h-5 w-5" /></div>
      <div><div className="text-sm font-semibold">{d.name}</div><div className="text-[11px] text-muted-foreground">{d.cuisine} · {d.city}</div></div>
    </div>
  ) },
  { key: "restaurant", header: "Restaurant" },
  { key: "rating", header: "Rating", render: (d) => <span className="inline-flex items-center gap-1 text-sm font-semibold"><Star className="h-3.5 w-3.5 fill-accent text-accent" />{d.rating}</span> },
  { key: "status", header: "Status", render: (d) => <StatusBadge status={d.status} /> },
];

function FoodPage() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ['admin', 'food'],
    queryFn: () => getAdminCollection<Dish>('food'),
  });

  return (
    <AdminShell title="Local Food Guide" breadcrumbs={[{ label: "Food Guide" }]}>
      {isError ? (
        <p className="text-sm text-destructive">Unable to load backend data.</p>
      ) : (
        <EntityManager<Dish>
          isLoading={isLoading}
          columns={columns}
          data={rows} searchKeys={["name", "city", "cuisine", "restaurant"]} primaryAction="New entry" />
        )}
    </AdminShell>
  );
}
