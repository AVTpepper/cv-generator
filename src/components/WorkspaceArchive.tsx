import { useState } from "react";
import { ArchiveOutlined, UnarchiveOutlined } from "@mui/icons-material";
import { Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from "@mui/material";
import { archiveTotal, MAX_ARCHIVE_ITEMS, type ArchiveCounts, type ArchiveMode } from "../lib/workspaceArchive";

type Props = {
  enabled: boolean;
  active: ArchiveCounts;
  archived: ArchiveCounts;
  archivedJobs: { id: string; role: string; company: string }[];
  changeArchive: (mode: ArchiveMode, expected: ArchiveCounts) => Promise<number>;
};

function describe(counts: ArchiveCounts) {
  const label = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  return `${label(counts.applications, "application")}, ${label(counts.documents, "document")}, and ${label(counts.reminders, "reminder")}`;
}

export function WorkspaceArchive({ enabled, active, archived, archivedJobs, changeArchive }: Props) {
  const [dialog, setDialog] = useState<{ mode: ArchiveMode; expected: ArchiveCounts } | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string }>();
  const archivedCount = archiveTotal(archived);
  function open(mode: ArchiveMode, expected: ArchiveCounts) {
    setFeedback(undefined);
    setDialog({ mode, expected });
  }
  async function confirm() {
    if (!dialog || busy || !enabled) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      const count = await changeArchive(dialog.mode, dialog.expected);
      setFeedback({ type: "success", text: `${count} ${count === 1 ? "record" : "records"} ${dialog.mode === "archive" ? "archived" : "restored"}.` });
      setDialog(null);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "";
      setFeedback({
        type: "error",
        text: /^(This workspace is too large|Your workspace changed)/.test(message)
          ? message : "Could not verify the archive change. Check your connection and current counts before trying again."
      });
      setDialog(null);
    } finally {
      setBusy(false);
    }
  }
  return <Card component="section" aria-labelledby="archive-title" sx={{ minWidth: 0 }}>
    <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
      <Typography id="archive-title" component="h2" variant="h6" fontWeight={750}>Start fresh with an archive</Typography>
      <Typography color="text.secondary" variant="body2" sx={{ my: 1.5 }}>
        Hide current applications, CVs, cover letters, and reminders from your active workspace. Your master profile, tracks,
        source CV uploads, writing preferences, and sign-in stay in place. Nothing is deleted.
      </Typography>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
        <Button startIcon={<ArchiveOutlined />} variant="outlined" disabled={!enabled || !archiveTotal(active) || busy}
          onClick={() => open("archive", active)}>Archive current workspace</Button>
        <Button startIcon={<UnarchiveOutlined />} disabled={!enabled || !archivedCount || busy}
          onClick={() => open("restore", archived)}>Restore all archived records</Button>
      </Stack>
      <Typography variant="caption" component="p" sx={{ mt: 1.25, overflowWrap: "anywhere" }}>
        Archived: {describe(archived)}.
      </Typography>
      {!!archivedJobs.length && <Box component="details" sx={{ mt: 1, overflowWrap: "anywhere" }}>
        <Typography component="summary" variant="body2">View archived applications</Typography>
        <Box component="ul" sx={{ pl: 2.5 }}>
          {archivedJobs.map((job) => <li key={job.id}>{job.role} at {job.company}</li>)}
        </Box>
      </Box>}
      {feedback && <Alert severity={feedback.type} sx={{ mt: 1.5, overflowWrap: "anywhere" }}>{feedback.text}</Alert>}
      <Dialog
        open={!!dialog} onClose={() => { if (!busy) setDialog(null); }} disableEscapeKeyDown={busy}
        aria-labelledby="archive-confirm-title" aria-describedby="archive-confirm-detail"
        fullWidth maxWidth="xs" slotProps={{ paper: { sx: { m: { xs: 1.5, sm: 4 }, width: { xs: "calc(100% - 24px)", sm: "calc(100% - 64px)" } } } }}>
        <DialogTitle id="archive-confirm-title">{dialog?.mode === "archive" ? "Archive your workspace?" : "Restore your archive?"}</DialogTitle>
        <DialogContent>
          <Typography id="archive-confirm-detail">
            {dialog && describe(dialog.expected)} will {dialog?.mode === "archive" ? "be hidden from the active workspace and dashboard. You can restore them here later. Close other Career Canvas tabs before continuing." :
            "return alongside any new records in your active workspace. Previously queued drafts will not restart automatically."}
          </Typography>
          {dialog && archiveTotal(dialog.expected) > MAX_ARCHIVE_ITEMS &&
            <Alert severity="warning" sx={{ mt: 1 }}>This exceeds the {MAX_ARCHIVE_ITEMS}-record limit for one safe change.</Alert>}
        </DialogContent>
        <DialogActions sx={{ flexWrap: "wrap", gap: 1, p: { xs: 1.5, sm: 2 } }}>
          <Button autoFocus disabled={busy} onClick={() => setDialog(null)}>Cancel</Button>
          <Button variant="contained" disabled={busy || !dialog || archiveTotal(dialog.expected) > MAX_ARCHIVE_ITEMS}
            onClick={() => void confirm()}>{busy ? "Working…" : dialog?.mode === "archive" ? "Archive records" : "Restore records"}</Button>
        </DialogActions>
      </Dialog>
    </CardContent>
  </Card>;
}
