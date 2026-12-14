import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminCollection } from "@/lib/api";
import { EntityManager, StatusBadge, type Column } from "@/components/admin/EntityManager";
import { Castle } from "lucide-react";

export const Route = { component: HeritagePage };

type Site = { id: number; name: string; state: string; era: string; type: string; unesco: boolean; status: "Published" | "Draft" | "Featured" };

const columns: Column<Site>[] = [
  { key: "name", header: "Site", render: (s) => (
    <div className="flex items-center gap-3">
      <div className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary"><Castle className="h-5 w-5" /></div>
      <div><div className="text-sm font-semibold">{s.name}</div><div className="text-[11px] text-muted-foreground">{s.state} · {s.era}</div></div>
    </div>
  ) },
  { key: "type", header: "Type" },
  { key: "unesco", header: "UNESCO", render: (s) => s.unesco ? <StatusBadge status="Verified" /> : <span className="text-xs text-muted-foreground">—</span> },
  { key: "status", header: "Status", render: (s) => <StatusBadge status={s.status} /> },
];

function HeritagePage() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ['admin', 'heritage'],
    queryFn: () => getAdminCollection<Site>('heritage'),
  });

  return (
    <AdminShell title="Culture & Heritage" breadcrumbs={[{ label: "Heritage" }]}>
      {isError ? (
        <p className="text-sm text-destructive">Unable to load backend data.</p>
      ) : (
        <EntityManager<Site>
          isLoading={isLoading}
          columns={columns}
          data={rows} searchKeys={["name", "state", "type"]} primaryAction="New heritage site" />
        )}
    </AdminShell>
  );
}
