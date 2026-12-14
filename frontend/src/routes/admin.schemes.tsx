import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminCollection } from "@/lib/api";
import { EntityManager, StatusBadge, type Column } from "@/components/admin/EntityManager";
import { FileText } from "lucide-react";

export const Route = { component: SchemesPage };

type Scheme = {
  id: number;
  code: string;
  name: string;
  ministry: string;
  eligibility: string;
  lastDate: string;
  status: "Published" | "Draft" | "Scheduled";
};

const columns: Column<Scheme>[] = [
  {
    key: "name",
    header: "Scheme",
    render: (s) => (
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary"><FileText className="h-5 w-5" /></div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{s.code}</div>
          <div className="text-sm font-semibold">{s.name}</div>
          <div className="text-[11px] text-muted-foreground">{s.ministry}</div>
        </div>
      </div>
    ),
  },
  { key: "eligibility", header: "Eligibility" },
  { key: "lastDate", header: "Last date", className: "text-muted-foreground" },
  { key: "status", header: "Status", render: (s) => <StatusBadge status={s.status} /> },
];

function SchemesPage() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ['admin', 'schemes'],
    queryFn: () => getAdminCollection<Scheme>('schemes'),
  });

  return (
    <AdminShell title="Government Schemes" breadcrumbs={[{ label: "Government Schemes" }]}>
      {isError ? (
        <p className="text-sm text-destructive">Unable to load backend data.</p>
      ) : (
        <EntityManager<Scheme>
          isLoading={isLoading}
          columns={columns}
          data={rows}
        searchKeys={["name", "code", "ministry"]}
        tabs={[
          { label: "All", value: "all", count: rows.length },
          { label: "Live", value: "l", count: 3 },
          { label: "Scheduled", value: "s", count: 1 },
          { label: "Drafts", value: "d", count: 1 },
        ]}
        primaryAction="New scheme"
      />
        )}
    </AdminShell>
  );
}
