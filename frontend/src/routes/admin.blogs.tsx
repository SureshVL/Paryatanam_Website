import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminCollection } from "@/lib/api";
import { EntityManager, StatusBadge, type Column } from "@/components/admin/EntityManager";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Eye } from "lucide-react";

export const Route = { component: BlogsPage };

type Blog = { id: number; title: string; author: string; initials: string; category: string; views: number; updated: string; status: "Published" | "Draft" | "Scheduled" };

const columns: Column<Blog>[] = [
  { key: "title", header: "Article", render: (b) => (
    <div>
      <div className="text-sm font-semibold">{b.title}</div>
      <div className="text-[11px] text-muted-foreground">{b.category}</div>
    </div>
  ) },
  { key: "author", header: "Author", render: (b) => (
    <div className="flex items-center gap-2">
      <Avatar className="h-7 w-7"><AvatarFallback className="bg-gradient-royal text-[10px] font-semibold text-primary-foreground">{b.initials}</AvatarFallback></Avatar>
      <span className="text-sm">{b.author}</span>
    </div>
  ) },
  { key: "views", header: "Views", render: (b) => <span className="inline-flex items-center gap-1 text-sm"><Eye className="h-3.5 w-3.5 text-muted-foreground" />{b.views.toLocaleString("en-IN")}</span> },
  { key: "updated", header: "Updated", className: "text-muted-foreground" },
  { key: "status", header: "Status", render: (b) => <StatusBadge status={b.status} /> },
];

function BlogsPage() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ['admin', 'blogs'],
    queryFn: () => getAdminCollection<Blog>('blogs'),
  });

  return (
    <AdminShell title="Blogs" breadcrumbs={[{ label: "Blogs" }]}>
      {isError ? (
        <p className="text-sm text-destructive">Unable to load backend data.</p>
      ) : (
        <EntityManager<Blog>
          isLoading={isLoading}
          columns={columns}
          data={rows} searchKeys={["title", "author", "category"]} primaryAction="New article" />
        )}
    </AdminShell>
  );
}
