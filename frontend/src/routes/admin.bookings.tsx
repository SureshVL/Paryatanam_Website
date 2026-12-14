import { useQuery } from "@tanstack/react-query";
import { AdminShell } from "@/components/admin/AdminShell";
import { getAdminCollection } from "@/lib/api";
import { EntityManager, StatusBadge, type Column } from "@/components/admin/EntityManager";
import { IndianRupee } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

export const Route = { component: BookingsPage };

type Booking = {
  id: string;
  tourist: string;
  initials: string;
  packageName: string;
  amount: number;
  status: "Confirmed" | "Pending" | "Cancelled" | "Refunded";
  payment: "Paid" | "Pending" | "Failed";
  travelDate: string;
  guide: string;
};

const columns: Column<Booking>[] = [
  { key: "id", header: "Booking ID", render: (b) => <span className="font-mono text-[12px] font-semibold text-primary">{b.id}</span> },
  {
    key: "tourist",
    header: "Tourist",
    render: (b) => (
      <div className="flex items-center gap-2.5">
        <Avatar className="h-8 w-8"><AvatarFallback className="bg-gradient-royal text-[11px] font-semibold text-primary-foreground">{b.initials}</AvatarFallback></Avatar>
        <div><div className="text-sm font-semibold">{b.tourist}</div></div>
      </div>
    ),
  },
  { key: "packageName", header: "Package" },
  { key: "amount", header: "Amount", render: (b) => <span className="inline-flex items-center font-semibold"><IndianRupee className="h-3.5 w-3.5" />{b.amount.toLocaleString("en-IN")}</span> },
  { key: "status", header: "Status", render: (b) => <StatusBadge status={b.status} /> },
  { key: "payment", header: "Payment", render: (b) => <StatusBadge status={b.payment} /> },
  { key: "travelDate", header: "Travel Date", className: "text-muted-foreground" },
  { key: "guide", header: "Guide", className: "text-muted-foreground" },
];

function BookingsPage() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ['admin', 'bookings'],
    queryFn: () => getAdminCollection<Booking>('bookings'),
  });

  return (
    <AdminShell title="Bookings" breadcrumbs={[{ label: "Bookings" }]}>
      {isError ? (
        <p className="text-sm text-destructive">Unable to load backend data.</p>
      ) : (
        <EntityManager<Booking>
          isLoading={isLoading}
          columns={columns}
          data={rows}
        searchKeys={["id", "tourist", "packageName"]}
        tabs={[
          { label: "All", value: "all", count: rows.length },
          { label: "Confirmed", value: "c", count: 4 },
          { label: "Pending", value: "p", count: 1 },
          { label: "Cancelled", value: "x", count: 1 },
          { label: "Refunded", value: "r", count: 1 },
        ]}
        primaryAction="New booking"
      />
        )}
    </AdminShell>
  );
}
