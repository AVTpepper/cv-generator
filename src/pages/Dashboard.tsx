import { Box, Button, Card, CardContent, Checkbox, Chip, Grid, Stack, Typography } from "@mui/material";
import { AddRounded, ArrowForwardRounded, CalendarMonthRounded } from "@mui/icons-material";
import { Link } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import { NextActions } from "../components/NextActions";
import { StatusChip } from "../components/StatusChip";
import { useAppStore } from "../store/AppStore";
import { useAuth } from "../auth/AuthContext";

export function Dashboard() {
  const { applications, reminders, tracks, toggleReminder } = useAppStore();
  const { user } = useAuth();
  const firstName = user?.displayName?.split(" ")[0] || "there";
  const active = applications.filter((a) => !["Rejected", "Withdrawn"].includes(a.status)).length;
  const interviews = applications.filter((a) => a.status === "Interviewing").length;
  return (
    <>
      <PageHeader eyebrow={new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} title={`Hello, ${firstName}`} subtitle="A focused overview of your search—and what deserves attention next."
        action={<Button component={Link} to="/applications/new" variant="contained" startIcon={<AddRounded />}>Add job</Button>} />
      <Grid container spacing={2.5}>
        <Grid size={12}>
          <NextActions applications={applications} reminders={reminders} tracks={tracks} />
        </Grid>
        {[
          { label: "Active applications", value: active, note: `${applications.length} total` },
          { label: "Interviews", value: interviews, note: "Keep the momentum" },
          { label: "Documents ready", value: applications.filter((a) => a.status === "Documents generated").length, note: "Ready to review" }
        ].map((stat) => (
          <Grid size={{ xs: 12, sm: 6, lg: 4 }} key={stat.label}>
            <Card><CardContent>
              <Typography variant="body2" color="text.secondary">{stat.label}</Typography>
              <Typography variant="h4" fontWeight={780} sx={{ my: .7 }}>{stat.value}</Typography>
              <Typography variant="caption" color="text.secondary">{stat.note}</Typography>
            </CardContent></Card>
          </Grid>
        ))}
        <Grid size={{ xs: 12, lg: 8 }}>
          <Card><CardContent sx={{ p: 3 }}>
            <Box sx={{ display: "flex", alignItems: "center", mb: 2.5 }}>
              <Box sx={{ flex: 1 }}><Typography variant="h6" fontWeight={750}>Recent applications</Typography><Typography variant="body2" color="text.secondary">Your latest activity</Typography></Box>
              <Button component={Link} to="/applications" endIcon={<ArrowForwardRounded />}>View all</Button>
            </Box>
            <Stack spacing={1}>
              {applications.map((app) => (
                <Box key={app.id} sx={{ display: "flex", alignItems: "center", gap: 2, p: 1.5, borderRadius: 2, "&:hover": { bgcolor: "action.hover" } }}>
                  <Box sx={{ width: 42, height: 42, borderRadius: 2, bgcolor: "primary.main", color: "primary.contrastText", display: "grid", placeItems: "center", fontWeight: 800 }}>{app.company[0]}</Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}><Typography fontWeight={700}>{app.role}</Typography><Typography variant="body2" color="text.secondary">{app.company} · {app.location}</Typography></Box>
                  <StatusChip status={app.status} />
                </Box>
              ))}
              {!applications.length && <Box sx={{ textAlign: "center", py: 5 }}><Typography fontWeight={700}>Your application list is empty</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ my: 1 }}>Add a role when you find something promising.</Typography>
                <Button component={Link} to="/applications/new" startIcon={<AddRounded />}>Add your first job</Button></Box>}
            </Stack>
          </CardContent></Card>
        </Grid>
        <Grid size={{ xs: 12, lg: 4 }}>
          <Stack spacing={2.5}>
            <Card><CardContent sx={{ p: 3 }}>
              <Typography id="application-reminders" tabIndex={-1} component="h2" variant="h6" fontWeight={750}>Reminders</Typography>
              <Stack spacing={1.5} sx={{ mt: 2 }}>
                {reminders.map((reminder) => (
                  <Box key={reminder.id} sx={{ display: "flex", gap: .5, alignItems: "flex-start" }}>
                    <Checkbox id={`reminder-${reminder.id}`} name={`reminder_${reminder.id}`} inputProps={{ "aria-label": `Mark ${reminder.title} complete` }} size="small" checked={reminder.done} onChange={() => toggleReminder(reminder.id)} />
                    <Box><Typography variant="body2" fontWeight={650} sx={{ textDecoration: reminder.done ? "line-through" : "none" }}>{reminder.title}</Typography>
                      <Chip size="small" icon={<CalendarMonthRounded />} label={new Date(reminder.dueAt).toLocaleString("sv-SE", { dateStyle: "medium", timeStyle: "short" })} sx={{ mt: .5 }} /></Box>
                  </Box>
                ))}
                {!reminders.length && <Typography variant="body2" color="text.secondary">No upcoming reminders.</Typography>}
              </Stack>
            </CardContent></Card>
          </Stack>
        </Grid>
      </Grid>
    </>
  );
}
