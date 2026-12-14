import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminCollection } from "@/lib/api";
import { EntityManager, StatusBadge, type Column } from "@/components/admin/EntityManager";
import { Building2 } from "lucide-react";

export const Route = { component: BankingPage };

type Partner = { id: number; bank: string; offer: string; discount: string; cards: string; emi: string; status: "Published" | "Scheduled" | "Draft" };

const columns: Column<Partner>[] = [
  { key: "bank", header: "Partner", render: (p) => (
    <div className="flex items-center gap-3">
      <div className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary"><Building2 className="h-5 w-5" /></div>
      <div><div className="text-sm font-semibold">{p.bank}</div><div className="text-[11px] text-muted-foreground">{p.offer}</div></div>
    </div>
  ) },
  { key: "discount", header: "Discount", render: (p) => <span className="text-sm font-semibold text-secondary">{p.discount}</span> },
  { key: "cards", header: "Eligible cards" },
  { key: "emi", header: "EMI" },
  { key: "status", header: "Status", render: (p) => <StatusBadge status={p.status} /> },
];

function BankingPage() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ['admin', 'banking'],
    queryFn: () => getAdminCollection<Partner>('banking'),
  });

  return (
    <AdminShell title="Banking Partners" breadcrumbs={[{ label: "Banking" }]}>
      {isError ? (
        <p className="text-sm text-destructive">Unable to load backend data.</p>
      ) : (
        <EntityManager<Partner>
          isLoading={isLoading}
          columns={columns}
          data={rows} searchKeys={["bank", "offer"]} primaryAction="New partner" />
        )}
    </AdminShell>
  );
}
