import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminCollection } from "@/lib/api";
import { EntityManager, StatusBadge, type Column } from "@/components/admin/EntityManager";
import { GraduationCap } from "lucide-react";

export const Route = { component: StudentsPage };

type Program = {
  id: number;
  title: string;
  institute: string;
  ageGroup: string;
  capacity: number;
  enrolled: number;
  discount: number;
  status: "Published" | "Draft" | "Scheduled";
};

const columns: Column<Program>[] = [
  {
    key: "title",
    header: "Program",
    render: (p) => (
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-md bg-secondary/10 text-secondary"><GraduationCap className="h-5 w-5" /></div>
        <div>
          <div className="text-sm font-semibold">{p.title}</div>
          <div className="text-[11px] text-muted-foreground">{p.institute} · Ages {p.ageGroup}</div>
        </div>
      </div>
    ),
  },
  {
    key: "enrolled",
    header: "Enrollment",
    render: (p) => {
      const pct = Math.round((p.enrolled / p.capacity) * 100);
      return (
        <div>
          <div className="text-xs">{p.enrolled}/{p.capacity}</div>
          <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-muted"><div className="h-full bg-secondary" style={{ width: `${pct}%` }} /></div>
        </div>
      );
    },
  },
  { key: "discount", header: "Discount", render: (p) => <span className="text-sm font-semibold text-accent">-{p.discount}%</span> },
  { key: "status", header: "Status", render: (p) => <StatusBadge status={p.status} /> },
];

function StudentsPage() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ['admin', 'students'],
    queryFn: () => getAdminCollection<Program>('students'),
  });

  return (
    <AdminShell title="Student Tourism" breadcrumbs={[{ label: "Student Tourism" }]}>
      {isError ? (
        <p className="text-sm text-destructive">Unable to load backend data.</p>
      ) : (
        <EntityManager<Program>
          isLoading={isLoading}
          columns={columns}
          data={rows}
        searchKeys={["title", "institute"]}
        tabs={[{ label: "All", value: "all", count: rows.length }, { label: "Live", value: "l", count: 3 }, { label: "Scheduled", value: "s", count: 1 }, { label: "Drafts", value: "d", count: 1 }]}
        primaryAction="New program"
      />
        )}
    </AdminShell>
  );
}
