import { Box, CircularProgress } from "@mui/material";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";

export function ProtectedRoute() {
  const { user, loading, configured } = useAuth();
  const location = useLocation();
  if (loading) return <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center" }}><CircularProgress /></Box>;
  if (configured && !user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}
