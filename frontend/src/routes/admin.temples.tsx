import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminCollection } from "@/lib/api";
import { EntityManager, StatusBadge, type Column } from "@/components/admin/EntityManager";
import { Church } from "lucide-react";

export const Route = { component: TemplesPage };

type Temple = { id: number; name: string; state: string; deity: string; timings: string; visitors: string; status: "Published" | "Draft" | "Featured" };

const columns: Column<Temple>[] = [
  { key: "name", header: "Temple", render: (t) => (
    <div className="flex items-center gap-3">
      <div className="grid h-10 w-10 place-items-center rounded-md bg-accent/10 text-accent"><Church className="h-5 w-5" /></div>
      <div><div className="text-sm font-semibold">{t.name}</div><div className="text-[11px] text-muted-foreground">{t.state} · {t.deity}</div></div>
    </div>
  ) },
  { key: "timings", header: "Timings" },
  { key: "visitors", header: "Footfall", render: (t) => <span className="text-sm font-semibold">{t.visitors}</span> },
  { key: "status", header: "Status", render: (t) => <StatusBadge status={t.status} /> },
];

function TemplesPage() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ['admin', 'temples'],
    queryFn: () => getAdminCollection<Temple>('temples'),
  });

  return (
    <AdminShell title="Temple Management" breadcrumbs={[{ label: "Temples" }]}>
      {isError ? (
        <p className="text-sm text-destructive">Unable to load backend data.</p>
      ) : (
        <EntityManager<Temple>
          isLoading={isLoading}
          columns={columns}
          data={rows} searchKeys={["name", "state", "deity"]} primaryAction="New temple" />
        )}
    </AdminShell>
  );
}
