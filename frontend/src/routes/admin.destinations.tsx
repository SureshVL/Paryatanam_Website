import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminCollection } from "@/lib/api";
import { EntityManager, StatusBadge, type Column } from "@/components/admin/EntityManager";
import { MapPin, Star } from "lucide-react";

export const Route = { component: DestinationsPage };

type Destination = {
  id: number;
  name: string;
  state: string;
  category: string;
  rating: number;
  packages: number;
  status: "Published" | "Draft" | "Featured";
};

const columns: Column<Destination>[] = [
  {
    key: "name",
    header: "Destination",
    render: (d) => (
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary"><MapPin className="h-5 w-5" /></div>
        <div>
          <div className="text-sm font-semibold">{d.name}</div>
          <div className="text-[11px] text-muted-foreground">{d.state}</div>
        </div>
      </div>
    ),
  },
  { key: "category", header: "Category" },
  {
    key: "rating",
    header: "Rating",
    render: (d) => (
      <div className="inline-flex items-center gap-1 text-sm font-semibold"><Star className="h-3.5 w-3.5 fill-accent text-accent" /> {d.rating}</div>
    ),
  },
  { key: "packages", header: "Packages", render: (d) => <span className="text-sm font-semibold">{d.packages}</span> },
  { key: "status", header: "Status", render: (d) => <StatusBadge status={d.status} /> },
];

function DestinationsPage() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ['admin', 'destinations'],
    queryFn: () => getAdminCollection<Destination>('destinations'),
  });

  return (
    <AdminShell title="Destinations" breadcrumbs={[{ label: "Destinations" }]}>
      {isError ? (
        <p className="text-sm text-destructive">Unable to load backend data.</p>
      ) : (
        <EntityManager<Destination>
          isLoading={isLoading}
          columns={columns}
          data={rows}
        searchKeys={["name", "state", "category"]}
        tabs={[
          { label: "All", value: "all", count: rows.length },
          { label: "Featured", value: "f", count: 3 },
          { label: "Heritage", value: "h", count: 2 },
          { label: "Nature", value: "n", count: 2 },
          { label: "Drafts", value: "d", count: 1 },
        ]}
        primaryAction="New destination"
      />
        )}
    </AdminShell>
  );
}
