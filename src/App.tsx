import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { Dashboard } from "./pages/Dashboard";
import { Applications } from "./pages/Applications";
import { NewApplication } from "./pages/NewApplication";
import { Profile } from "./pages/Profile";
import { Documents } from "./pages/Documents";
import { Settings } from "./pages/Settings";
import { Login } from "./pages/Login";
import { ApplicationExplorer } from "./pages/ApplicationExplorer";
import { DiscoverJobs } from "./pages/DiscoverJobs";
import { ProtectedRoute } from "./auth/ProtectedRoute";

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<Dashboard />} />
          <Route path="applications" element={<Applications />} />
          <Route path="explore" element={<ApplicationExplorer />} />
          <Route path="discover" element={<DiscoverJobs />} />
          <Route path="applications/new" element={<NewApplication />} />
          <Route path="profile" element={<Profile />} />
          <Route path="documents" element={<Documents />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
