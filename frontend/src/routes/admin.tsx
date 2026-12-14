import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/lib/auth-context";
import { Route as AdminIndexRoute } from "./admin.index";

export const Route = { component: AdminRoute };

const AdminIndex = AdminIndexRoute.component;

function AdminRoute() {
  const { isAuthenticated, isAdmin, isLoading } = useAuth();
  const { pathname } = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to={`/auth/login?redirect=${encodeURIComponent(pathname)}`} replace />;
  }

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return pathname === "/admin" ? <AdminIndex /> : <Outlet />;
}