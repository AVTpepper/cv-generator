import { useCallback, useEffect, useState } from "react";
import { AddRounded, DashboardRounded, OpenInNewRounded, TableRowsRounded } from "@mui/icons-material";
import { Alert, Box, Button, Card, CardContent, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, Tab, Tabs, Typography } from "@mui/material";
import { TextField } from "../components/AccessibleTextField";
import { Link } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import { StatusChip } from "../components/StatusChip";
import { useAppStore } from "../store/AppStore";
import type { Application, ApplicationStatus } from "../types";
import { useAuth } from "../auth/AuthContext";
import { generateInitialDocument } from "../lib/automaticDocuments";
import { selectTrackFacts } from "../lib/quickApplication";
import { canPrepareSuggestion, suggestionUrl } from "../lib/jobSuggestions";
import { friendlyError } from "../lib/errors";

const stages: ApplicationStatus[] = ["Job added", "Generating documents", "Documents generated", "Applied", "Interviewing", "Offer", "Rejected", "Withdrawn"];

export function Applications() {
  const { applications, updateApplication, commitPreparedDrafts, documents, profileItems, tracks, personalDetails } = useAppStore();
  const { user } = useAuth();
  const [view, setView] = useState(0);
  const [sortBy, setSortBy] = useState<"deadline" | "status" | "updated">("deadline");
  const [dragOverStage, setDragOverStage] = useState<ApplicationStatus | null>(null);
  const [generationQueue, setGenerationQueue] = useState<string[]>([]);
  const [activeGenerationId, setActiveGenerationId] = useState<string | null>(null);
  const [failedGenerationIds, setFailedGenerationIds] = useState<string[]>([]);
  const [generationError, setGenerationError] = useState("");
  const [submissionAppId, setSubmissionAppId] = useState<string | null>(null);
  const [submittedIds, setSubmittedIds] = useState<string[]>([]);
  const [detail, setDetail] = useState<{ application: Application; kind: "contact" | "instructions" | "deadline" | "description" } | null>(null);
  const [historyApplication, setHistoryApplication] = useState<Application | null>(null);
  const submissionDocuments = documents.filter((document) => document.applicationId === submissionAppId);
  const sortedApplications = [...applications].sort((a, b) => {
    if (sortBy === "status") {
      const statusDifference = stages.indexOf(a.status) - stages.indexOf(b.status);
      if (statusDifference) return statusDifference;
    }
    if (sortBy === "updated") {
      return (b.statusChangedAt ?? b.createdAt).localeCompare(a.statusChangedAt ?? a.createdAt);
    }
    const aDeadline = a.deadline || "9999-12-31";
    const bDeadline = b.deadline || "9999-12-31";
    return aDeadline.localeCompare(bDeadline) || a.company.localeCompare(b.company);
  });
  const enqueueGeneration = useCallback((id: string) => {
    setGenerationQueue((current) => activeGenerationId === id || current.includes(id) ? current : [...current, id]);
  }, [activeGenerationId]);
  const generateDocuments = useCallback(async (application: Application) => {
    const history = application.statusHistory ?? [{
      status: application.status,
      changedAt: application.statusChangedAt ?? application.createdAt
    }];
    const generatingHistory = history.at(-1)?.status === "Generating documents"
      ? history
      : [...history, {
        status: "Generating documents" as const,
        changedAt: application.statusChangedAt ?? new Date().toISOString()
      }];
    try {
      const relevantFacts = selectTrackFacts(profileItems, application.trackId);
      if (!relevantFacts.length) throw new Error("Add experience or skills to the selected career track before retrying.");
      if (!canPrepareSuggestion(application)) throw new Error("A detailed job description is required before preparing drafts.");
      const requiredTypes = (application.requiresCoverLetter || application.prepareCoverLetter ? ["cv", "coverLetter"] : ["cv"]) as Array<"cv" | "coverLetter">;
      const missingTypes = requiredTypes.filter((type) =>
        !documents.some((document) => document.applicationId === application.id && document.type === type)
      );
      const candidateName = personalDetails.fullName || user?.displayName || user?.email?.split("@")[0] || "";
      const drafts = await Promise.all(missingTypes.map(async (type) => {
        const draft = await generateInitialDocument({
          application, type, profileItems: relevantFacts, tracks, personalDetails, candidateName,
          omitPersonalContact: true
        });
        if (!draft.title || !draft.sections.some((section) => section.content.trim())) {
          throw new Error("The AI did not return a complete draft. Review the job description and retry.");
        }
        return { ...draft, id: `${application.id}-${type}` };
      }));
      const completedAt = new Date().toISOString();
      await commitPreparedDrafts(application.id, drafts, {
        status: "Documents generated",
        statusChangedAt: completedAt,
        statusHistory: [...generatingHistory, { status: "Documents generated", changedAt: completedAt }],
        documentGenerationError: ""
      });
      setFailedGenerationIds((current) => current.filter((id) => id !== application.id));
    } catch (reason) {
      const message = friendlyError(reason, reason instanceof Error && /^(Add experience|A detailed job|The AI did not)/.test(reason.message)
        ? reason.message : "Document generation failed. Choose Retry drafts to try again.");
      setFailedGenerationIds((current) => current.includes(application.id) ? current : [...current, application.id]);
      setGenerationError(`${application.role} at ${application.company}: ${message}`);
      await updateApplication(application.id, { documentGenerationError: message });
    }
  }, [documents, personalDetails, profileItems, tracks, updateApplication, commitPreparedDrafts, user]);
  useEffect(() => {
    const waitingIds = applications
      .filter((application) => application.status === "Generating documents"
        && tracks.some((track) => track.id === application.trackId)
        && !application.documentGenerationError
        && !failedGenerationIds.includes(application.id))
      .sort((a, b) => (a.statusChangedAt ?? a.createdAt).localeCompare(b.statusChangedAt ?? b.createdAt))
      .map((application) => application.id);
    setGenerationQueue((current) => {
      const next = [...current];
      waitingIds.forEach((id) => {
        if (id !== activeGenerationId && !next.includes(id)) next.push(id);
      });
      return next.filter((id) => waitingIds.includes(id));
    });
  }, [activeGenerationId, applications, failedGenerationIds, tracks]);
  useEffect(() => {
    if (activeGenerationId || !generationQueue.length) return;
    const [nextId] = generationQueue;
    const application = applications.find((candidate) => candidate.id === nextId);
    setGenerationQueue((current) => current.slice(1));
    if (!application) return;
    setActiveGenerationId(nextId);
    setGenerationError("");
    void generateDocuments(application).finally(() => setActiveGenerationId(null));
  }, [activeGenerationId, applications, generateDocuments, generationQueue]);
  const changeStatus = (id: string, status: ApplicationStatus) => {
    const application = applications.find((candidate) => candidate.id === id);
    if (!application) return;
    if (status === "Generating documents") {
      if (activeGenerationId === id || generationQueue.includes(id)) return;
      const changedAt = new Date().toISOString();
      const history = application.statusHistory ?? [{
        status: application.status,
        changedAt: application.statusChangedAt ?? application.createdAt
      }];
      const statusHistory = application.status === "Generating documents"
        ? history
        : [...history, { status: "Generating documents" as const, changedAt }];
      setGenerationError("");
      setFailedGenerationIds((current) => current.filter((candidateId) => candidateId !== id));
      void updateApplication(id, {
        status: "Generating documents",
        statusChangedAt: changedAt,
        statusHistory,
        prepareCoverLetter: true,
        documentGenerationError: ""
      }).then(() => enqueueGeneration(id));
      return;
    }
    if (application.status === status) return;
    if (status !== "Applied") {
      const changedAt = new Date().toISOString();
      void updateApplication(id, {
        status, statusChangedAt: changedAt,
        statusHistory: [...(application.statusHistory ?? [{ status: application.status, changedAt: application.statusChangedAt ?? application.createdAt }]), { status, changedAt }]
      });
      return;
    }
    setSubmissionAppId(id); setSubmittedIds(application?.submittedDocumentIds ?? []);
  };
  const detailButtons = (app: Application) => <Stack direction="row" spacing={.5} useFlexGap flexWrap="wrap" sx={{ mt: 1.25 }}>
    {(app.status === "Job added" && canPrepareSuggestion(app) || app.documentGenerationError) &&
      <Button size="small" variant="contained"
        disabled={activeGenerationId === app.id || generationQueue.includes(app.id)}
        onClick={() => changeStatus(app.id, "Generating documents")}>
        {app.documentGenerationError ? "Retry drafts" : "Prepare drafts"}
      </Button>}
    {suggestionUrl(app.url) && <Button size="small" variant="outlined" href={suggestionUrl(app.url)} target="_blank" rel="noopener noreferrer" startIcon={<OpenInNewRounded />}>Open employer listing</Button>}
    <Button size="small" variant="outlined" component={Link} to={app.submittedDocumentIds?.length
      ? `/documents?view=documents&applicationId=${encodeURIComponent(app.id)}`
      : `/documents?applicationId=${encodeURIComponent(app.id)}`}>{app.status === "Documents generated" ? "Review drafts" : "Documents"}</Button>
    <Button size="small" variant="outlined" onClick={() => setDetail({ application: app, kind: "contact" })}>Contact info</Button>
    <Button size="small" variant="outlined" onClick={() => setDetail({ application: app, kind: "instructions" })}>Instructions</Button>
    <Button size="small" variant="outlined" onClick={() => setDetail({ application: app, kind: "deadline" })}>Deadline</Button>
    <Button size="small" variant="outlined" onClick={() => setDetail({ application: app, kind: "description" })}>Job description</Button>
    <Button size="small" variant="outlined" onClick={() => setHistoryApplication(app)}>History</Button>
  </Stack>;
  return (
    <>
      <PageHeader eyebrow="Application tracker" title="Your opportunities" subtitle="Move each role forward without losing the details."
        action={<Button component={Link} to="/applications/new" variant="contained" startIcon={<AddRounded />}>Add job</Button>} />
      {generationError && <Alert severity="error" sx={{ mb: 2 }}>{generationError}</Alert>}
      <Card sx={{ mb: 2.5 }}><CardContent sx={{ py: 1, "&:last-child": { pb: 1 }, display: "flex", alignItems: "center", gap: { xs: 1, sm: 2 }, flexWrap: "wrap" }}>
        <Tabs value={view} onChange={(_, value) => setView(value)} aria-label="Application view"><Tab icon={<DashboardRounded />} iconPosition="start" label="Board" /><Tab icon={<TableRowsRounded />} iconPosition="start" label="Table" /></Tabs>
        <Box sx={{ flex: 1, display: { xs: "none", sm: "block" } }} />
        <TextField id="application-sort" name="applicationSort" select size="small" label="Sort jobs by" value={sortBy}
          onChange={(event) => setSortBy(event.target.value as typeof sortBy)} sx={{ width: { xs: "100%", sm: 190 } }}>
          <MenuItem value="deadline">Deadline</MenuItem>
          <MenuItem value="status">Status</MenuItem>
          <MenuItem value="updated">Last status change</MenuItem>
        </TextField>
        <Typography variant="body2" color="text.secondary">{applications.length} applications</Typography>
      </CardContent></Card>
      {view === 0 ? (
        <Box role="region" aria-label="Application board" tabIndex={0} sx={{ maxWidth: "100%", overflowX: "auto", pb: 2 }}>
          <Box sx={{ display: "flex", gap: 2, width: "max-content", minWidth: "100%", px: .5 }}>
          {stages.map((stage) => {
            const items = sortedApplications.filter((a) => a.status === stage);
            return <Box key={stage}
              onDragOver={(event) => { event.preventDefault(); setDragOverStage(stage); }}
              onDragLeave={() => setDragOverStage((current) => current === stage ? null : current)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOverStage(null);
                const applicationId = event.dataTransfer.getData("text/application-id");
                if (applicationId) changeStatus(applicationId, stage);
              }}
              sx={{
                width: 210, flexShrink: 0, borderRadius: 2, p: .5, mx: -.5,
                bgcolor: dragOverStage === stage ? "action.hover" : "transparent",
                outline: dragOverStage === stage ? "2px dashed" : "none",
                outlineColor: "primary.main"
              }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", mb: 1.5 }}><Typography fontWeight={750}>{stage}</Typography><Typography color="text.secondary">{items.length}</Typography></Box>
              <Stack spacing={1.5}>{items.map((app) => <Card key={app.id} variant="outlined"
                draggable={activeGenerationId !== app.id && !generationQueue.includes(app.id)}
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/application-id", app.id);
                  event.dataTransfer.effectAllowed = "move";
                }}
                sx={{ cursor: activeGenerationId === app.id || generationQueue.includes(app.id) ? "default" : "grab" }}><CardContent>
                <Typography fontWeight={750}>{app.role}</Typography><Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{app.company}</Typography>
                <Typography variant="caption" color="text.secondary">{app.location}</Typography>
                <Typography variant="caption" color={app.deadline ? "text.primary" : "text.secondary"} sx={{ display: "block", mt: .5 }}>
                  Deadline: {app.deadline ? new Date(`${app.deadline}T12:00:00`).toLocaleDateString("sv-SE") : "Not specified"}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>CV + {app.requiresCoverLetter ? "cover letter required" : "no cover letter required"}</Typography>
                {detailButtons(app)}
                <TextField id={`application-status-${app.id}`} name={`applicationStatus_${app.id}`} select fullWidth disabled={activeGenerationId === app.id || generationQueue.includes(app.id)}
                  value={app.status} sx={{ mt: 1.5 }} onChange={(e) => changeStatus(app.id, e.target.value as ApplicationStatus)}>
                  {stages.map((s) => <MenuItem value={s} key={s}>{s}</MenuItem>)}
                </TextField>
                {activeGenerationId === app.id && <Typography variant="caption" color="text.secondary">Generating required first drafts…</Typography>}
                {generationQueue.includes(app.id) && <Typography variant="caption" color="text.secondary">
                  Queue position {generationQueue.indexOf(app.id) + 1}
                </Typography>}
                {app.documentGenerationError && <Alert severity="error" sx={{ mt: 1 }}>{app.documentGenerationError}</Alert>}
              </CardContent></Card>)}</Stack>
            </Box>;
          })}
        </Box></Box>
      ) : (
        <Card><CardContent>
          <Box sx={{ display: { xs: "none", md: "grid" }, gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1.1fr) minmax(0, 1.1fr) minmax(0, 1.3fr) minmax(0, 1fr)", gap: 2, pb: 1 }}>
            {["Role and company", "Location", "Deadline", "Status", "Changed"].map((heading) =>
              <Typography key={heading} variant="caption" fontWeight={750} color="text.secondary">{heading}</Typography>)}
          </Box>
          <Stack divider={<Box sx={{ borderTop: 1, borderColor: "divider" }} />}>
            {sortedApplications.map((app) => <Box key={app.id} sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 2fr) minmax(0, 1.1fr) minmax(0, 1.1fr) minmax(0, 1.3fr) minmax(0, 1fr)" }, gap: 2, alignItems: "center", py: 2 }}>
              <Box><Typography fontWeight={750}>{app.role}</Typography><Typography variant="body2" color="text.secondary">{app.company}</Typography></Box>
              <Typography variant="body2">{app.location}</Typography>
              <Typography variant="body2">{app.deadline ? new Date(`${app.deadline}T12:00:00`).toLocaleDateString("sv-SE") : "Not specified"}</Typography>
              <TextField id={`table-application-status-${app.id}`} name={`tableApplicationStatus_${app.id}`} select size="small"
                disabled={activeGenerationId === app.id || generationQueue.includes(app.id)} value={app.status}
                onChange={(event) => changeStatus(app.id, event.target.value as ApplicationStatus)}>
                {stages.map((status) => <MenuItem value={status} key={status}>{status}</MenuItem>)}
              </TextField>
              <Box><Typography variant="body2">{new Date(app.statusChangedAt ?? app.createdAt).toLocaleString("sv-SE")}</Typography>
                <Typography variant="caption" color="text.secondary">Status changed</Typography></Box>
              <Box sx={{ gridColumn: { md: "1 / -1" } }}>{detailButtons(app)}</Box>
            </Box>)}
          </Stack>
        </CardContent></Card>
      )}
      {!applications.length && <Card sx={{ mt: 2 }}><CardContent sx={{ textAlign: "center", py: 7 }}>
        <Typography variant="h6" fontWeight={750}>No applications yet</Typography>
        <Typography color="text.secondary" sx={{ my: 1.5 }}>Add a job to start tracking it and creating tailored documents.</Typography>
        <Button component={Link} to="/applications/new" variant="contained" startIcon={<AddRounded />}>Add your first job</Button>
      </CardContent></Card>}
      <Dialog open={Boolean(submissionAppId)} onClose={() => setSubmissionAppId(null)} fullWidth maxWidth="sm">
        <DialogTitle>Select submitted documents</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary" sx={{ mb: 2 }}>Choose the exact CV, cover letter, or other versions sent with this application. Unselected initial drafts will be removed after you mark it as applied.</Typography>
          {!submissionDocuments.length && <Alert severity="warning">No saved document versions belong to this application yet. Save a final version before marking it as applied.</Alert>}
          <Stack>{submissionDocuments.map((document) => <FormControlLabel key={document.id} control={<Checkbox id={`submitted-${document.id}`} name={`submitted_${document.id}`}
            checked={submittedIds.includes(document.id)} onChange={(event) => setSubmittedIds((current) => event.target.checked ? [...current, document.id] : current.filter((id) => id !== document.id))} />}
            label={`${document.title} · ${document.type} · ${document.lifecycle ?? "initial"} · version ${document.version}`} />)}</Stack>
        </DialogContent>
        <DialogActions><Button onClick={() => setSubmissionAppId(null)}>Cancel</Button><Button variant="contained" disabled={!submissionDocuments.length || !submittedIds.length} onClick={() => {
          if (!submissionAppId) return;
          const application = applications.find((candidate) => candidate.id === submissionAppId);
          if (!application) return;
          const changedAt = new Date().toISOString();
          void updateApplication(submissionAppId, {
            status: "Applied", submittedDocumentIds: submittedIds, statusChangedAt: changedAt,
            statusHistory: [...(application.statusHistory ?? [{ status: application.status, changedAt: application.statusChangedAt ?? application.createdAt }]), { status: "Applied", changedAt }]
          }).then(() => setSubmissionAppId(null));
        }}>Mark as applied</Button></DialogActions>
      </Dialog>
      <Dialog open={Boolean(detail)} onClose={() => setDetail(null)} fullWidth maxWidth="md">
        <DialogTitle>
          {detail?.kind === "contact" ? "Application contact information"
            : detail?.kind === "instructions" ? "Application instructions"
              : detail?.kind === "deadline" ? "Application deadline" : "Job description"}
        </DialogTitle>
        <DialogContent>
          {detail && <>
            <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 2 }}>{detail.application.role} · {detail.application.company}</Typography>
            {detail.kind === "contact" && (detail.application.contactInfo
              ? <Typography sx={{ whiteSpace: "pre-wrap" }}>{detail.application.contactInfo}</Typography>
              : <Alert severity="info">No application contact information was saved for this role.</Alert>)}
            {detail.kind === "instructions" && (detail.application.applicationInstructions
              ? <Typography sx={{ whiteSpace: "pre-wrap" }}>{detail.application.applicationInstructions}</Typography>
              : <Alert severity="info">No separate application instructions were saved. Check the full job description.</Alert>)}
            {detail.kind === "deadline" && (detail.application.deadline
              ? <Typography variant="h6">{new Date(`${detail.application.deadline}T12:00:00`).toLocaleDateString("sv-SE", { year: "numeric", month: "long", day: "numeric" })}</Typography>
              : <Alert severity="info">No deadline was specified in the saved advert.</Alert>)}
            {detail.kind === "description" && <Stack spacing={2}>
              <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{detail.application.description || "No job description was saved."}</Typography>
              {detail.application.notes && <Box>
                <Typography component="h3" variant="subtitle2">Private notes</Typography>
                <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{detail.application.notes}</Typography>
              </Box>}
            </Stack>}
            {detail.kind === "description" && detail.application.url && <Button href={detail.application.url} target="_blank" rel="noopener noreferrer" sx={{ mt: 2 }}>Open original listing</Button>}
          </>}
        </DialogContent>
        <DialogActions><Button onClick={() => setDetail(null)}>Close</Button></DialogActions>
      </Dialog>
      <Dialog open={Boolean(historyApplication)} onClose={() => setHistoryApplication(null)} fullWidth maxWidth="sm">
        <DialogTitle>Status history</DialogTitle>
        <DialogContent>
          {historyApplication && <>
            <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 2 }}>{historyApplication.role} · {historyApplication.company}</Typography>
            <Stack spacing={1.25}>
              {(historyApplication.statusHistory ?? [{
                status: historyApplication.status,
                changedAt: historyApplication.statusChangedAt ?? historyApplication.createdAt
              }]).slice().reverse().map((event, index) => <Box key={`${event.status}-${event.changedAt}-${index}`} sx={{ p: 1.5, border: 1, borderColor: "divider", borderRadius: 2 }}>
                <StatusChip status={event.status} />
                <Typography variant="body2" sx={{ mt: .75 }}>{new Date(event.changedAt).toLocaleString("sv-SE")}</Typography>
              </Box>)}
            </Stack>
          </>}
        </DialogContent>
        <DialogActions><Button onClick={() => setHistoryApplication(null)}>Close</Button></DialogActions>
      </Dialog>
    </>
  );
}
