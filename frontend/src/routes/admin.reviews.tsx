import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminCollection } from "@/lib/api";
import { EntityManager, StatusBadge, type Column } from "@/components/admin/EntityManager";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Star } from "lucide-react";

export const Route = { component: ReviewsPage };

type Review = { id: number; author: string; initials: string; target: string; rating: number; excerpt: string; date: string; status: "Approved" | "Pending" | "Featured" | "Archived" };

const columns: Column<Review>[] = [
  { key: "author", header: "Author", render: (r) => (
    <div className="flex items-center gap-2">
      <Avatar className="h-8 w-8"><AvatarFallback className="bg-gradient-royal text-[11px] font-semibold text-primary-foreground">{r.initials}</AvatarFallback></Avatar>
      <div><div className="text-sm font-semibold">{r.author}</div><div className="text-[11px] text-muted-foreground">{r.target}</div></div>
    </div>
  ) },
  { key: "rating", header: "Rating", render: (r) => (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star key={i} className={`h-3.5 w-3.5 ${i < r.rating ? "fill-accent text-accent" : "text-muted-foreground/40"}`} />
      ))}
    </div>
  ) },
  { key: "excerpt", header: "Review", render: (r) => <span className="line-clamp-1 text-sm text-muted-foreground">{r.excerpt}</span> },
  { key: "date", header: "Date", className: "text-muted-foreground" },
  { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
];

function ReviewsPage() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ['admin', 'reviews'],
    queryFn: () => getAdminCollection<Review>('reviews'),
  });

  return (
    <AdminShell title="Reviews" breadcrumbs={[{ label: "Reviews" }]}>
      {isError ? (
        <p className="text-sm text-destructive">Unable to load backend data.</p>
      ) : (
        <EntityManager<Review>
          isLoading={isLoading}
          columns={columns}
          data={rows}
        searchKeys={["author", "target", "excerpt"]}
        tabs={[
          { label: "All", value: "all", count: rows.length },
          { label: "Pending", value: "p", count: 2 },
          { label: "Featured", value: "f", count: 1 },
          { label: "Approved", value: "a", count: 2 },
        ]}
        primaryAction="Publish reply"
      />
        )}
    </AdminShell>
  );
}
