import { useState } from "react";
import { Alert, Box, Button, Card, CardContent, Collapse, MenuItem, Stack, Typography } from "@mui/material";
import { Link, useNavigate } from "react-router-dom";
import { useAppStore } from "../store/AppStore";
import { canPrepareSuggestion, MAX_PREPARED_SUGGESTIONS, deduplicateSuggestions, parseJobSuggestions, type JobSuggestion } from "../lib/jobSuggestions";
import { TextField } from "./AccessibleTextField";

const example = '[{"role":"Illustrator","company":"Example studio","location":"Remote","url":"https://example.com/jobs/123","deadline":"2099-12-31","notes":"Why this role fits."}]';

export function JobSuggestionImport() {
  const { tracks, applications, loading, addJobSuggestions } = useAppStore();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [rows, setRows] = useState<JobSuggestion[] | null>(null);
  const [selection, setSelection] = useState("");
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string }>();
  const [saving, setSaving] = useState(false);
  const trackId = selection || (tracks.length === 1 ? tracks[0].id : "");
  const unique = rows ? deduplicateSuggestions(rows, applications) : [];
  const preparedCount = unique.filter(canPrepareSuggestion).length;
  function preview() {
    setMessage(undefined);
    try {
      setRows(parseJobSuggestions(input));
    } catch (error) {
      setRows(null);
      setMessage({ type: "error", text: error instanceof Error ? error.message : "Could not read the suggestions." });
    }
  }
  async function save(prepare = false) {
    if (!rows || !unique.length || !trackId || saving || loading || (prepare && (!preparedCount || preparedCount > MAX_PREPARED_SUGGESTIONS))) return;
    setSaving(true);
    setMessage(undefined);
    try {
      const count = await (prepare ? addJobSuggestions(unique, trackId, true) : addJobSuggestions(unique, trackId));
      if (prepare && count) {
        navigate("/applications");
        return;
      }
      setInput("");
      setRows(null);
      const skipped = rows.length - count;
      setMessage({
        type: "success",
        text: `${count} job ${count === 1 ? "suggestion" : "suggestions"} saved as Job added.${skipped ? ` ${skipped} duplicate${skipped === 1 ? "" : "s"} skipped.` : ""}`
      });
    } catch {
      setMessage({ type: "error", text: "Couldn’t save suggestions. Your import is still here; check your connection and retry." });
    } finally {
      setSaving(false);
    }
  }
  return (
    <Card component="section" aria-labelledby="job-suggestion-heading">
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <Typography id="job-suggestion-heading" component="h2" variant="h6">Job suggestions</Typography>
        <Typography variant="body2" color="text.secondary">
          Bring in a shortlist from any source. Suggestions save privately as “Job added”; nothing is sent to employers.
        </Typography>
        <Button aria-expanded={open} aria-controls="job-suggestion-import" onClick={() => setOpen(!open)} sx={{ mt: 1 }}>
          {open ? "Hide importer" : "Import suggestions"}
        </Button>
        <Collapse in={open}>
          <Stack id="job-suggestion-import" spacing={1.5} sx={{ mt: 1 }}>
            <Typography variant="body2">
              Paste a JSON list with role, company and original HTTPS listing URL. Location, deadline (YYYY-MM-DD), description and notes are optional.
            </Typography>
            <Box component="details">
              <Typography component="summary" variant="body2" sx={{ cursor: "pointer" }}>See copyable example</Typography>
              <Box component="pre" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: ".8rem" }}>{example}</Box>
            </Box>
            <TextField id="suggestion-import-payload" label="Job suggestions JSON" value={input} multiline rows={4} disabled={saving}
              onChange={(event) => { setInput(event.target.value); setRows(null); setMessage(undefined); }} />
            {tracks.length ? <TextField id="suggestion-import-track" label="Suggestion career track" select size="small"
              value={trackId} disabled={saving} onChange={(event) => setSelection(event.target.value)}>
              {tracks.map((track) => <MenuItem key={track.id} value={track.id}>{track.name}</MenuItem>)}
            </TextField> : !loading && <Typography variant="body2">Create a career track in <Link to="/profile">Profile</Link> before saving.</Typography>}
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
              <Button variant="outlined" disabled={!input.trim() || saving} onClick={preview}>Preview suggestions</Button>
              {rows && <Button variant="contained" disabled={!unique.length || !trackId || saving || !!loading}
                onClick={() => void save()}>{saving ? "Saving…" : "Save suggestions"}</Button>}
              {rows && <Button variant="contained"
                disabled={!trackId || saving || !!loading || !preparedCount || preparedCount > MAX_PREPARED_SUGGESTIONS}
                onClick={() => void save(true)}>Save & prepare drafts</Button>}
            </Stack>
            {rows && <Box aria-live="polite">
              <Typography variant="caption" color="text.secondary">
                Save & prepare drafts runs AI for up to {MAX_PREPARED_SUGGESTIONS} jobs with a description, using your selected track.
                Keep the tracker open while it makes a CV and cover letter for review. Listings without enough description are saved without drafts. Nothing is submitted.
              </Typography>
              <Typography variant="body2">{unique.length} new · {rows.length - unique.length} duplicates skipped</Typography>
              <Box component="ul" sx={{ m: 0, pl: 3 }}>
                {unique.map((job) => <Typography component="li" variant="body2" key={job.url} sx={{ overflowWrap: "anywhere" }}>
                  {job.role} · {job.company}{job.location ? ` · ${job.location}` : ""}{job.deadline ? ` · Deadline ${job.deadline}` : ""}
                  {" · "}<a href={job.url} target="_blank" rel="noreferrer">Original advert</a>
                  {job.notes && <Box component="span" sx={{ display: "block", color: "text.secondary" }}>{job.notes}</Box>}
                </Typography>)}
              </Box>
            </Box>}
            {message && <Alert severity={message.type}>{message.text}{message.type === "success" && <> <Link to="/applications">Open tracker</Link></>}</Alert>}
          </Stack>
        </Collapse>
      </CardContent>
    </Card>
  );
}
