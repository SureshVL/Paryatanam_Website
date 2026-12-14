import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminCollection } from "@/lib/api";
import { EntityManager, StatusBadge, type Column } from "@/components/admin/EntityManager";
import { BookOpen, Users2 } from "lucide-react";

export const Route = { component: TrainingPage };

type Course = { id: number; title: string; category: string; lessons: number; enrolled: number; certified: number; status: "Published" | "Draft" | "Scheduled" };

const columns: Column<Course>[] = [
  { key: "title", header: "Course", render: (c) => (
    <div className="flex items-center gap-3">
      <div className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary"><BookOpen className="h-5 w-5" /></div>
      <div><div className="text-sm font-semibold">{c.title}</div><div className="text-[11px] text-muted-foreground">{c.category} · {c.lessons} lessons</div></div>
    </div>
  ) },
  { key: "enrolled", header: "Enrolled", render: (c) => <span className="inline-flex items-center gap-1 text-sm"><Users2 className="h-3.5 w-3.5 text-muted-foreground" />{c.enrolled}</span> },
  { key: "certified", header: "Certified", render: (c) => <span className="text-sm font-semibold text-secondary">{c.certified}</span> },
  { key: "status", header: "Status", render: (c) => <StatusBadge status={c.status} /> },
];

function TrainingPage() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ['admin', 'training'],
    queryFn: () => getAdminCollection<Course>('training'),
  });

  return (
    <AdminShell title="Training Center" breadcrumbs={[{ label: "Training" }]}>
      {isError ? (
        <p className="text-sm text-destructive">Unable to load backend data.</p>
      ) : (
        <EntityManager<Course>
          isLoading={isLoading}
          columns={columns}
          data={rows} searchKeys={["title", "category"]} primaryAction="New course" />
        )}
    </AdminShell>
  );
}
