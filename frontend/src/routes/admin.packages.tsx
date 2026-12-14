import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminCollection } from "@/lib/api";
import { EntityManager, StatusBadge, type Column } from "@/components/admin/EntityManager";
import { IndianRupee, Users2 } from "lucide-react";

export const Route = { component: PackagesPage };

type Package = {
  id: number;
  code: string;
  title: string;
  region: string;
  duration: string;
  price: number;
  discount: number;
  seats: number;
  sold: number;
  status: "Published" | "Draft" | "Scheduled" | "Archived";
};

const columns: Column<Package>[] = [
  {
    key: "title",
    header: "Package",
    render: (p) => (
      <div>
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{p.code}</div>
        <div className="text-sm font-semibold">{p.title}</div>
        <div className="text-[11px] text-muted-foreground">{p.region}</div>
      </div>
    ),
  },
  { key: "duration", header: "Duration" },
  {
    key: "price",
    header: "Price",
    render: (p) => (
      <div>
        <div className="inline-flex items-center text-sm font-semibold"><IndianRupee className="h-3.5 w-3.5" />{p.price.toLocaleString("en-IN")}</div>
        {p.discount > 0 && <div className="text-[11px] text-accent">-{p.discount}% offer</div>}
      </div>
    ),
  },
  {
    key: "sold",
    header: "Occupancy",
    render: (p) => {
      const pct = Math.round((p.sold / p.seats) * 100);
      return (
        <div>
          <div className="flex items-center gap-1 text-xs text-muted-foreground"><Users2 className="h-3 w-3" /> {p.sold}/{p.seats}</div>
          <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-gradient-royal" style={{ width: `${pct}%` }} />
          </div>
        </div>
      );
    },
  },
  { key: "status", header: "Status", render: (p) => <StatusBadge status={p.status} /> },
];

function PackagesPage() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ['admin', 'packages'],
    queryFn: () => getAdminCollection<Package>('packages'),
  });

  return (
    <AdminShell title="Tour Packages" breadcrumbs={[{ label: "Packages" }]}>
      {isError ? (
        <p className="text-sm text-destructive">Unable to load backend data.</p>
      ) : (
        <EntityManager<Package>
          isLoading={isLoading}
          columns={columns}
          data={rows}
        searchKeys={["title", "code", "region"]}
        tabs={[
          { label: "All", value: "all", count: rows.length },
          { label: "Published", value: "p", count: 5 },
          { label: "Drafts", value: "d", count: 1 },
          { label: "Scheduled", value: "s", count: 1 },
          { label: "Archived", value: "a", count: 1 },
        ]}
        primaryAction="New package"
      />
        )}
    </AdminShell>
  );
}
