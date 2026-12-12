import { useEffect, useRef, useState, type FormEvent } from "react";
import { Alert, Box, Button, Card, CardContent, Chip, Divider, Grid, LinearProgress, MenuItem, Stack, Typography } from "@mui/material";
import { LaunchRounded, SearchRounded } from "@mui/icons-material";
import { Link } from "react-router-dom";
import { TextField } from "../components/AccessibleTextField";
import { PageHeader } from "../components/PageHeader";
import { JobSuggestionImport } from "../components/JobSuggestionImport";
import { externalJobSources, jobMarkets, searchOpenJobs, type FoundJob, type JobMarket } from "../lib/jobDiscovery";

type Search =
  | { kind: "idle" }
  | { kind: "loading" | "error"; market: JobMarket }
  | { kind: "ready"; market: JobMarket; jobs: FoundJob[] };

const keywordExamples = ["matematiklärare", "IB teacher", "frontend developer", "learning designer"];

export function DiscoverJobs() {
  const [keywords, setKeywords] = useState("");
  const [market, setMarket] = useState<JobMarket>("Malmö");
  const [search, setSearch] = useState<Search>({ kind: "idle" });
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  function clearSearch() {
    active.current?.abort();
    active.current = null;
    setSearch({ kind: "idle" });
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = keywords.trim();
    if (q.length < 2 || q.length > 100 || market === "Copenhagen") return;
    active.current?.abort();
    const request = new AbortController();
    active.current = request;
    setSearch({ kind: "loading", market });
    const timer = window.setTimeout(() => {
      if (active.current !== request) return;
      request.abort();
      active.current = null;
      setSearch({ kind: "error", market });
    }, 12_000);
    try {
      const jobs = await searchOpenJobs(q, market, request.signal);
      if (active.current === request) setSearch({ kind: "ready", market, jobs });
    } catch {
      if (active.current === request) setSearch({ kind: "error", market });
    } finally {
      window.clearTimeout(timer);
      if (active.current === request) active.current = null;
    }
  }
  return (
    <>
      <PageHeader eyebrow="Job search" title="Discover jobs" subtitle="Find roles, check the original posting, and bring promising adverts into your application tracker." />
      <Stack spacing={2.5}>
        <JobSuggestionImport />
        <Card><CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Box component="form" onSubmit={(event) => void submit(event)}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <TextField id="discover-keywords" name="keywords" label="Job title or keywords" fullWidth size="small"
                value={keywords} onChange={(event) => { clearSearch(); setKeywords(event.target.value); }} inputProps={{ maxLength: 100 }} />
              <TextField id="discover-market" name="market" label="Search area" select size="small" value={market}
                onChange={(event) => { clearSearch(); setMarket(event.target.value as JobMarket); }} sx={{ minWidth: { sm: 155 } }}>
                {jobMarkets.map((area) => <MenuItem key={area} value={area}>{area}</MenuItem>)}
              </TextField>
              {market !== "Copenhagen" && <Button variant="contained" type="submit" sx={{ flexShrink: 0 }}
                disabled={keywords.trim().length < 2 || search.kind === "loading"} startIcon={<SearchRounded />}>Search Platsbanken</Button>}
            </Stack>
            <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1} sx={{ mt: 1.5 }}>
              {keywordExamples.map((example) => <Chip key={example} label={example} size="small" variant="outlined"
                onClick={() => { clearSearch(); setKeywords(example); }} />)}
            </Stack>
          </Box>
          <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 1.5 }}>
            Search sends only the terms you enter and the selected area to Platsbanken. External links use your search terms when opened. Your profile is never sent from this page.
          </Typography>
        </CardContent></Card>
        {market === "Copenhagen" ? <Alert severity="info">
          Copenhagen listings open on their original sites below. This view does not import Danish listings.
        </Alert> : <>
          {market === "Remote" && <Alert severity="info">
            Platsbanken’s remote flag can include hybrid work. Confirm location and residence requirements with the employer.
          </Alert>}
          {search.kind === "loading" && <Box role="status"><Typography sx={{ mb: 1 }}>Searching Platsbanken…</Typography><LinearProgress /></Box>}
          {search.kind === "error" && <Alert severity="error">Platsbanken didn’t respond. Try again or open a source below.</Alert>}
          {search.kind === "ready" && <Box aria-live="polite">
            <Typography component="h2" variant="h6" sx={{ mb: 1 }}>
              Platsbanken · {search.jobs.length} {search.jobs.length === 1 ? "listing" : "listings"} shown
            </Typography>
            {!search.jobs.length ? <Alert severity="info">No listings found in this batch. Try shorter keywords, a Swedish job title or another source.</Alert>
              : <Grid container spacing={1.5}>
                {search.jobs.map((job) => <Grid key={job.id} size={{ xs: 12, md: 6 }}>
                  <Card variant="outlined" sx={{ height: "100%" }}><CardContent>
                    <Typography component="h3" variant="subtitle1" fontWeight={750}>{job.role}</Typography>
                    <Typography color="text.secondary">{[job.company || "Employer not provided", job.location].filter(Boolean).join(" · ")}</Typography>
                    <Typography variant="body2" sx={{ mt: 1 }}>{job.deadline ? `Deadline: ${job.deadline}` : "Deadline not shown"}</Typography>
                    <Stack direction={{ xs: "column", sm: "row" }} sx={{ mt: 1.5 }} spacing={.5}>
                      <Button href={job.url} rel="noreferrer" target="_blank" endIcon={<LaunchRounded />}>Original advert</Button>
                      <Button component={Link} to="/applications/new" state={{ discoveredJob: job }} variant="outlined">
                        Prepare application
                      </Button>
                    </Stack>
                  </CardContent></Card>
                </Grid>)}
              </Grid>}
          </Box>}
        </>}
        <Divider />
        <Box>
          <Typography component="h2" variant="h6">Search on the original sites</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            These links open the source in a new tab; results are not pulled into Career Canvas. Paste a listing you like into New Application.
          </Typography>
          <Grid container spacing={1}>
            {externalJobSources(keywords, market).map((source) => <Grid size={{ xs: 12, sm: 6 }} key={source.name}>
              <Card variant="outlined" sx={{ height: "100%" }}><CardContent>
                <Typography component="h3" variant="subtitle2" sx={{ mb: .5 }}>
                  <Button href={source.url} target="_blank" rel="noreferrer" endIcon={<LaunchRounded />} size="small" sx={{ px: 0 }}>{source.name}</Button>
                </Typography>
                <Typography variant="body2" color="text.secondary">{source.detail}</Typography>
              </CardContent></Card>
            </Grid>)}
          </Grid>
          <Button component={Link} to="/applications/new" sx={{ mt: 1 }}>Paste a listing</Button>
        </Box>
      </Stack>
    </>
  );
}
