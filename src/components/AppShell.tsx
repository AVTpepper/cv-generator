import { useState } from "react";
import {
  AppBar, Avatar, Box, Drawer, IconButton, List, ListItemButton, ListItemIcon, ListItemText,
  Toolbar, Typography, useMediaQuery, useTheme, Button
} from "@mui/material";
import {
  DashboardRounded, WorkOutlineRounded, PersonOutlineRounded, DescriptionOutlined,
  SettingsOutlined, MenuRounded, AutoAwesomeRounded, FilterAltOutlined, SearchRounded
} from "@mui/icons-material";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

const drawerWidth = 248;
const nav = [
  { label: "Dashboard", path: "/", icon: <DashboardRounded /> },
  { label: "Applications", path: "/applications", icon: <WorkOutlineRounded /> },
  { label: "Application history", path: "/explore", icon: <FilterAltOutlined /> },
  { label: "Discover jobs", path: "/discover", icon: <SearchRounded /> },
  { label: "Master profile", path: "/profile", icon: <PersonOutlineRounded /> },
  { label: "Documents", path: "/documents", icon: <DescriptionOutlined /> },
  { label: "Settings", path: "/settings", icon: <SettingsOutlined /> }
];

export function AppShell() {
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down("md"));
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { user, logout } = useAuth();
  const drawer = (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", p: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, px: 1, py: 2 }}>
        <Avatar sx={{ bgcolor: "primary.main", width: 36, height: 36 }}><AutoAwesomeRounded fontSize="small" /></Avatar>
        <Box>
          <Typography fontWeight={800} lineHeight={1}>Career Canvas</Typography>
          <Typography variant="caption" color="text.secondary">Make your next move</Typography>
        </Box>
      </Box>
      <List sx={{ mt: 2 }}>
        {nav.map((item) => (
          <ListItemButton
            key={item.path}
            component={NavLink}
            to={item.path}
            onClick={() => setOpen(false)}
            selected={item.path === "/" ? location.pathname === "/" : location.pathname.startsWith(item.path)}
            sx={{ borderRadius: 2.5, mb: .5 }}
          >
            <ListItemIcon sx={{ minWidth: 40 }}>{item.icon}</ListItemIcon>
            <ListItemText primary={item.label} primaryTypographyProps={{ fontWeight: 650 }} />
          </ListItemButton>
        ))}
      </List>
      <Box sx={{ mt: "auto", p: 1.5, bgcolor: "action.hover", borderRadius: 3 }}>
        <Typography variant="caption" color="text.secondary">Signed in as</Typography>
        <Typography variant="body2" fontWeight={700} noWrap>{user?.email ?? "Local preview"}</Typography>
        {user && <Button size="small" onClick={() => void logout()} sx={{ mt: .5, px: 0 }}>Sign out</Button>}
      </Box>
    </Box>
  );
  return (
    <Box sx={{ display: "flex", minHeight: "100vh" }}>
      {mobile ? (
        <Drawer open={open} onClose={() => setOpen(false)} PaperProps={{ sx: { width: drawerWidth, maxWidth: "100%" } }}>{drawer}</Drawer>
      ) : (
        <Drawer
          variant="permanent"
          sx={{
            width: drawerWidth,
            flexShrink: 0,
            "& .MuiDrawer-paper": { width: drawerWidth, boxSizing: "border-box", borderRightColor: "divider" }
          }}
        >
          {drawer}
        </Drawer>
      )}
      <AppBar
        position="fixed"
        color="transparent"
        elevation={0}
        sx={{ ml: mobile ? 0 : `${drawerWidth}px`, width: mobile ? "100%" : `calc(100% - ${drawerWidth}px)`, backdropFilter: "blur(14px)" }}
      >
        <Toolbar>
          {mobile && <IconButton aria-label="Open navigation" onClick={(event) => { event.currentTarget.blur(); setOpen(true); }} sx={{ mr: 1 }}><MenuRounded /></IconButton>}
          <Box sx={{ flex: 1 }} />
          <Avatar sx={{ ml: 1, width: 34, height: 34, bgcolor: "secondary.main", fontSize: 14 }}>{(user?.displayName || user?.email || "U").slice(0, 2).toUpperCase()}</Avatar>
        </Toolbar>
      </AppBar>
      <Box component="main" sx={{ flex: "1 1 0", minWidth: 0, pt: 10, px: { xs: 1.5, sm: 3, lg: 5 }, pb: 6,
        // Let long imported titles, filenames, and URLs wrap instead of sizing the app.
        overflowWrap: "anywhere" }}>
        <Outlet />
      </Box>
    </Box>
  );
}
