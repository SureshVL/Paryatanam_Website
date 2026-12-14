import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminCollection } from "@/lib/api";
import { EntityManager, StatusBadge, type Column } from "@/components/admin/EntityManager";
import { Trophy } from "lucide-react";

export const Route = { component: SportsPage };

type Event = { id: number; name: string; sport: string; state: string; venue: string; date: string; status: "Published" | "Scheduled" | "Draft" };

const columns: Column<Event>[] = [
  {
    key: "name", header: "Event",
    render: (e) => (
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-md bg-accent/10 text-accent"><Trophy className="h-5 w-5" /></div>
        <div><div className="text-sm font-semibold">{e.name}</div><div className="text-[11px] text-muted-foreground">{e.sport}</div></div>
      </div>
    ),
  },
  { key: "state", header: "State" },
  { key: "venue", header: "Venue" },
  { key: "date", header: "Schedule", className: "text-muted-foreground" },
  { key: "status", header: "Status", render: (e) => <StatusBadge status={e.status} /> },
];

function SportsPage() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ['admin', 'sports'],
    queryFn: () => getAdminCollection<Event>('sports'),
  });

  return (
    <AdminShell title="Sports Tourism" breadcrumbs={[{ label: "Sports Tourism" }]}>
      {isError ? (
        <p className="text-sm text-destructive">Unable to load backend data.</p>
      ) : (
        <EntityManager<Event>
          isLoading={isLoading}
          columns={columns}
          data={rows} searchKeys={["name", "state", "venue", "sport"]} primaryAction="New event" />
        )}
    </AdminShell>
  );
}
