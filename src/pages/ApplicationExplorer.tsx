import { useMemo, useState } from "react";
import { AddRounded, GridViewRounded, SearchRounded, TableRowsRounded, TuneRounded } from "@mui/icons-material";
import {
  Box, Button, Card, CardContent, Chip, InputAdornment, MenuItem, Stack, ToggleButton,
  ToggleButtonGroup, Typography
} from "@mui/material";
import { Link } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import { StatusChip } from "../components/StatusChip";
import { TextField } from "../components/AccessibleTextField";
import { useAppStore } from "../store/AppStore";
import type { ApplicationStatus } from "../types";
import { getApplicationDate, isInMonth, type ApplicationDateField } from "../lib/applicationFilters";

const statuses: ApplicationStatus[] = [
  "Job added", "Generating documents", "Documents generated", "Applied",
  "Interviewing", "Offer", "Rejected", "Withdrawn"
];

function monthLabel(month: string) {
  if (!month) return "All time";
  return new Date(`${month}-01T12:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function dateLabel(value?: string) {
  return value ? new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "—";
}

export function ApplicationExplorer() {
  const { applications } = useAppStore();
  const [dateField, setDateField] = useState<ApplicationDateField>("applied");
  const [month, setMonth] = useState("");
  const [status, setStatus] = useState<ApplicationStatus | "all">("all");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"table" | "cards">("table");

  const filtered = useMemo(() => applications
    .map((application) => ({ application, activityDate: getApplicationDate(application, dateField) }))
    .filter(({ application, activityDate }) => {
      const words = `${application.role} ${application.company} ${application.location}`.toLocaleLowerCase();
      return isInMonth(activityDate, month)
        && (status === "all" || application.status === status)
        && words.includes(query.trim().toLocaleLowerCase());
    })
    .sort((a, b) => (b.activityDate ?? "").localeCompare(a.activityDate ?? "")), [applications, dateField, month, query, status]);

  const companies = new Set(filtered.map(({ application }) => application.company.trim().toLocaleLowerCase())).size;
  const active = filtered.filter(({ application }) => application.status === "Interviewing" || application.status === "Offer").length;
  const dateHeading = dateField === "applied" ? "Applied" : dateField === "added" ? "Added" : "Updated";

  return (
    <>
      <PageHeader
        eyebrow="Application explorer"
        title="Find the jobs you’re looking for"
        subtitle="Filter your application history by month, activity, status, company, role, or location."
        action={<Button component={Link} to="/applications/new" variant="contained" startIcon={<AddRounded />}>Add job</Button>}
      />

      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
            <TuneRounded color="primary" />
            <Typography fontWeight={750}>Filters</Typography>
            {(month || status !== "all" || query) && <Button size="small" onClick={() => { setMonth(""); setStatus("all"); setQuery(""); }}>Clear</Button>}
          </Stack>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", lg: "minmax(0, 1.2fr) repeat(2, minmax(0, 1fr)) minmax(0, 2fr)" }, gap: 2 }}>
            <TextField id="explorer-activity" name="explorerActivity" select label="Activity date" value={dateField}
              onChange={(event) => setDateField(event.target.value as ApplicationDateField)}>
              <MenuItem value="applied">Date applied</MenuItem>
              <MenuItem value="added">Date job was added</MenuItem>
              <MenuItem value="updated">Last status change</MenuItem>
            </TextField>
            <TextField id="explorer-month" name="explorerMonth" type="month" label="Month" value={month}
              onChange={(event) => setMonth(event.target.value)} InputLabelProps={{ shrink: true }} />
            <TextField id="explorer-status" name="explorerStatus" select label="Current status" value={status}
              onChange={(event) => setStatus(event.target.value as ApplicationStatus | "all")}>
              <MenuItem value="all">All statuses</MenuItem>
              {statuses.map((item) => <MenuItem key={item} value={item}>{item}</MenuItem>)}
            </TextField>
            <TextField id="explorer-search" name="explorerSearch" label="Search jobs" value={query}
              placeholder="Role, company, or location" onChange={(event) => setQuery(event.target.value)}
              InputProps={{ startAdornment: <InputAdornment position="start"><SearchRounded /></InputAdornment> }} />
          </Box>
        </CardContent>
      </Card>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(3, minmax(0, 1fr))" }, gap: 2, mb: 3 }}>
        {[
          { label: `${dateHeading} applications`, value: filtered.length },
          { label: "Companies", value: companies },
          { label: "Interviewing or offer", value: active }
        ].map((item) => <Card key={item.label}><CardContent>
          <Typography variant="h4" fontWeight={800}>{item.value}</Typography>
          <Typography color="text.secondary">{item.label}</Typography>
        </CardContent></Card>)}
      </Box>

      <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ sm: "center" }} justifyContent="space-between" gap={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h6" fontWeight={750}>{monthLabel(month)}</Typography>
          <Typography variant="body2" color="text.secondary">{filtered.length} matching {filtered.length === 1 ? "job" : "jobs"}</Typography>
        </Box>
        <ToggleButtonGroup exclusive size="small" value={view} onChange={(_, next) => next && setView(next)}>
          <ToggleButton value="table" aria-label="Table view"><TableRowsRounded sx={{ mr: .75 }} />Table</ToggleButton>
          <ToggleButton value="cards" aria-label="Card view"><GridViewRounded sx={{ mr: .75 }} />Cards</ToggleButton>
        </ToggleButtonGroup>
      </Stack>

      {!filtered.length ? <Card><CardContent sx={{ textAlign: "center", py: 7 }}>
        <Typography variant="h6" fontWeight={750}>No matching applications</Typography>
        <Typography color="text.secondary" sx={{ mt: 1 }}>Try another month, activity date, or a broader search.</Typography>
      </CardContent></Card> : view === "table" ? (
        <Card sx={{ overflow: "hidden" }}><Box role="region" aria-label="Application history table" tabIndex={0} sx={{ maxWidth: "100%", overflowX: "auto" }}>
          <Box sx={{ minWidth: 760 }}>
            <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1fr)", gap: 2, px: 2.5, py: 1.5, bgcolor: "action.hover" }}>
              {["Role and company", "Location", "Current status", dateHeading].map((heading) =>
                <Typography key={heading} variant="caption" fontWeight={750} color="text.secondary">{heading}</Typography>)}
            </Box>
            {filtered.map(({ application, activityDate }) => <Box key={application.id}
              sx={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1fr)", gap: 2, alignItems: "center", px: 2.5, py: 2, borderTop: 1, borderColor: "divider" }}>
              <Box><Typography fontWeight={750}>{application.role}</Typography><Typography variant="body2" color="text.secondary">{application.company}</Typography></Box>
              <Typography variant="body2">{application.location || "—"}</Typography>
              <Box><StatusChip status={application.status} /></Box>
              <Typography variant="body2">{dateLabel(activityDate)}</Typography>
            </Box>)}
          </Box>
        </Box></Card>
      ) : (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", xl: "repeat(3, minmax(0, 1fr))" }, gap: 2 }}>
          {filtered.map(({ application, activityDate }) => <Card key={application.id}><CardContent>
            <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" gap={1} alignItems="flex-start">
              <Box><Typography variant="h6" fontWeight={750}>{application.role}</Typography><Typography color="text.secondary">{application.company}</Typography></Box>
              <StatusChip status={application.status} />
            </Stack>
            <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1} sx={{ mt: 2 }}><Chip size="small" label={application.location || "No location"} /><Chip size="small" label={`${dateHeading} ${dateLabel(activityDate)}`} /></Stack>
          </CardContent></Card>)}
        </Box>
      )}
    </>
  );
}
