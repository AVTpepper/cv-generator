import { useRef, useState } from "react";
import { Alert, Box, Button, Card, CardContent, Checkbox, Collapse, FormControlLabel, Grid, LinearProgress, MenuItem, Typography } from "@mui/material";
import { TextField } from "../components/AccessibleTextField";
import { AutoAwesomeRounded, LinkRounded } from "@mui/icons-material";
import { useLocation, useNavigate } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import { useAppStore } from "../store/AppStore";
import { callAi } from "../lib/ai";
import { friendlyError } from "../lib/errors";
import { useAuth } from "../auth/AuthContext";
import type { FoundJob } from "../lib/jobDiscovery";
import { suggestionUrl } from "../lib/jobSuggestions";
import { prepareApplication, type QuickJob } from "../lib/quickApplication";
import type { JobAnalysis, Language } from "../types";

const languages: Language[] = ["English", "Swedish", "Danish", "Norwegian"];

export function NewApplication() {
  const { addApplication, addApplicationWithDrafts, tracks, profileItems, personalDetails } = useAppStore();
  const { user } = useAuth();
  const navigate = useNavigate();
  const discoveredJob = (useLocation().state as { discoveredJob?: FoundJob } | null)?.discoveredJob;
  const [extracting, setExtracting] = useState(false);
  const [extractProgress, setExtractProgress] = useState(0);
  const [extractStatus, setExtractStatus] = useState("");
  const [extractError, setExtractError] = useState("");
  const [jobAnalysis, setJobAnalysis] = useState<JobAnalysis | undefined>();
  const [form, setForm] = useState<QuickJob>(() => ({
    company: discoveredJob?.company ?? "", role: discoveredJob?.role ?? "", location: discoveredJob?.location ?? "",
    url: discoveredJob?.url ?? "", description: discoveredJob?.description.slice(0, 60_000) ?? "", trackId: "",
    deadline: discoveredJob?.deadline ?? "", contactInfo: "", applicationInstructions: "", requiresCoverLetter: false
  }));
  const update = (key: string, value: string) => setForm((old) => ({ ...old, [key]: value }));
  const [language, setLanguage] = useState<Language>("English");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [quickStatus, setQuickStatus] = useState("");
  const draftRequestId = useRef("");
  const manualSaveId = useRef("");
  const draftInFlight = useRef(false);
  const retrySave = useRef<{ key: string; bundle: Extract<Awaited<ReturnType<typeof prepareApplication>>, { kind: "ready" }> } | null>(null);
  const trackId = form.trackId || (tracks.length === 1 ? tracks[0].id : "");
  const busy = extracting || Boolean(quickStatus);
  const pasteLength = form.description.trim().length;
  const draftBoth = async () => {
    if (busy || draftInFlight.current) return;
    draftInFlight.current = true;
    draftRequestId.current ||= crypto.randomUUID();
    const key = JSON.stringify([form, trackId, language]);
    setExtractError(""); setExtractProgress(0);
    setQuickStatus(form.company.trim() && form.role.trim() ? "Preparing your application…" : "Reading the pasted job description…");
    try {
      const result = retrySave.current?.key === key ? retrySave.current.bundle : await prepareApplication({
        id: draftRequestId.current, job: { ...form, trackId }, language, profileItems, tracks, personalDetails,
        candidateName: personalDetails.fullName || user?.displayName || user?.email?.split("@")[0] || "",
        onDrafting: () => setQuickStatus("Drafting your CV and cover letter…")
      });
      if (result.kind === "needs-details") {
        setForm(result.details);
        setDetailsOpen(true);
        setExtractError("The advert didn’t identify the company or role. Fill in what’s missing below, then draft again.");
        requestAnimationFrame(() => document.getElementById(!result.details.company ? "job-company" : "job-role")?.focus());
        return;
      }
      retrySave.current = { key, bundle: result };
      setQuickStatus("Saving both private drafts…");
      await addApplicationWithDrafts(result.application, result.documents);
      retrySave.current = null;
      navigate(`/documents?applicationId=${encodeURIComponent(result.application.id)}&language=${encodeURIComponent(language)}&from=quick-draft`);
    } catch (reason) {
      setExtractError(friendlyError(reason, "The drafts could not be prepared. Your job text is still here; try again."));
    } finally { draftInFlight.current = false; setQuickStatus(""); }
  };
  const extract = () => {
    setExtracting(true); setExtractError(""); setExtractProgress(12);
    setExtractStatus(form.description ? "Reading the pasted job description…" : "Requesting the job listing…");
    const progressTimer = window.setInterval(() => setExtractProgress((current) => {
      const next = Math.min(current + 4, 91);
      if (next >= 82) setExtractStatus("Validating the extracted job details…");
      else if (next >= 62) setExtractStatus("Structuring the role, company, location, and deadline…");
      else if (next >= 38) setExtractStatus("Identifying useful information in the listing…");
      return next;
    }), 700);
    void callAi<{ data: {
      company?: string; role?: string; location?: string; deadline?: string;
      fullDescription?: string; originalFullDescription?: string; contactInfo?: string; applicationInstructions?: string;
      requiresCoverLetter?: boolean;
    } }>(
      "extractJob",
      {
        ...(form.url.trim() ? { url: form.url.trim() } : {}),
        ...(form.description.trim() ? { pastedText: form.description.trim() } : {})
      }
    ).then((result) => {
      const englishDescription = result.data.fullDescription?.trim() ?? "";
      const originalDescription = result.data.originalFullDescription?.trim() ?? "";
      const combinedDescription = originalDescription && originalDescription !== englishDescription
        ? `${englishDescription}\n\n(${originalDescription})`
        : englishDescription;
      setForm((current) => ({
        ...current,
        company: result.data.company || current.company,
        role: result.data.role || current.role,
        location: result.data.location || current.location,
        deadline: result.data.deadline && /^\d{4}-\d{2}-\d{2}$/.test(result.data.deadline) ? result.data.deadline : current.deadline,
        description: combinedDescription || current.description,
        contactInfo: result.data.contactInfo || current.contactInfo,
        applicationInstructions: result.data.applicationInstructions || current.applicationInstructions,
        requiresCoverLetter: result.data.requiresCoverLetter ?? current.requiresCoverLetter
      }));
      setExtractProgress(100); setExtractStatus("Job details extracted. Review them before saving.");
    }).catch((reason) => setExtractError(friendlyError(reason, "The job listing could not be extracted. Paste its text instead or try again.")))
      .finally(() => { window.clearInterval(progressTimer); setExtracting(false); });
  };
  const manualReady = Boolean(form.company.trim() && form.role.trim() && trackId && pasteLength <= 60_000);
  async function saveWithoutAnalysis() {
    if (busy || draftInFlight.current || !manualReady) return;
    const url = form.url.trim() ? suggestionUrl(form.url) : "";
    if (form.url.trim() && !url) {
      setExtractError("Use a direct HTTPS job listing URL or leave the link blank.");
      return;
    }
    draftInFlight.current = true;
    manualSaveId.current ||= crypto.randomUUID();
    setExtractError("");
    setQuickStatus("Saving the job to your private tracker…");
    const createdAt = new Date().toISOString();
    try {
      await addApplication({
        ...form, id: manualSaveId.current, trackId, url,
        company: form.company.trim(), role: form.role.trim(),
        status: "Job added", createdAt, statusChangedAt: createdAt,
        statusHistory: [{ status: "Job added", changedAt: createdAt }]
      });
      navigate("/applications");
    } catch (reason) {
      setExtractError(friendlyError(reason, "The job could not be saved. Your details are still here; try again."));
    } finally {
      draftInFlight.current = false;
      setQuickStatus("");
    }
  }
  const submit = () => {
    setExtracting(true); setExtractError(""); setExtractStatus("Analyzing what the employer actually needs…"); setExtractProgress(25);
    void Promise.all([
      callAi<{ data: JobAnalysis }>("analyzeJob", { description: form.description, role: form.role, company: form.company }),
      callAi<{ data: { contactInfo?: string; applicationInstructions?: string; deadline?: string; requiresCoverLetter?: boolean } }>("extractJob", { pastedText: form.description })
    ])
      .then(([analysisResult, extractionResult]) => {
        setJobAnalysis(analysisResult.data); setExtractProgress(100);
        const extractedDeadline = extractionResult.data.deadline ?? "";
        const enriched = {
          ...form, trackId,
          contactInfo: form.contactInfo || extractionResult.data.contactInfo || "",
          applicationInstructions: form.applicationInstructions || extractionResult.data.applicationInstructions || "",
          requiresCoverLetter: form.requiresCoverLetter || extractionResult.data.requiresCoverLetter === true,
          deadline: form.deadline || (/^\d{4}-\d{2}-\d{2}$/.test(extractedDeadline) ? extractedDeadline : "")
        };
        const createdAt = new Date().toISOString();
        return addApplication({
          id: crypto.randomUUID(), ...enriched, jobAnalysis: analysisResult.data,
          status: "Job added", createdAt, statusChangedAt: createdAt,
          statusHistory: [{ status: "Job added", changedAt: createdAt }]
        });
      })
      .then(() => navigate("/applications"))
      .catch((reason) => setExtractError(friendlyError(reason, "The job could not be analyzed and saved. Please try again.")))
      .finally(() => setExtracting(false));
  };
  return (
    <>
      <PageHeader eyebrow="New opportunity" title="Start an application" subtitle="Paste the advert and create two private drafts to review before you apply." />
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 8 }}><Card><CardContent sx={{ p: { xs: 2, sm: 4 } }}>
          {discoveredJob && <Alert severity="info" sx={{ mb: 2 }}>
            {discoveredJob.description ? "Advert imported from Platsbanken. Check the original advert for application instructions." : "Platsbanken did not include the full text. Paste it from the original advert before drafting."}{" "}
            <Button href={discoveredJob.url} target="_blank" rel="noreferrer" size="small">Original advert</Button>
          </Alert>}
          <TextField id="job-description" name="jobDescription" autoComplete="off" label="Job description" multiline minRows={7} fullWidth disabled={busy}
            value={form.description} onChange={(e) => update("description", e.target.value)} />
          <Grid container spacing={2} sx={{ my: 2 }}>
            <Grid size={{ xs: 12, sm: 6 }}><TextField id="job-track" name="trackId" autoComplete="off" select required label="Career track" fullWidth disabled={busy} value={trackId} onChange={(e) => update("trackId", e.target.value)}
              helperText={tracks.length ? "Uses facts from this track and shared experience." : "Create a track in Master profile first."}>
              {tracks.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
            </TextField></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><TextField id="job-draft-language" name="draftLanguage" select fullWidth label="Draft language" disabled={busy}
              value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
              {languages.map((item) => <MenuItem key={item} value={item}>{item}</MenuItem>)}
            </TextField></Grid>
          </Grid>
          <Button type="button" disabled={busy || !trackId || pasteLength < 20 || pasteLength > 60000} variant="contained"
            startIcon={<AutoAwesomeRounded />} onClick={() => void draftBoth()}>Draft CV &amp; cover letter</Button>
          <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 1 }}>
            Sends the advert and relevant profile facts to the existing AI service. Nothing is sent to the employer.
          </Typography>
          {pasteLength > 60000 && <Alert severity="warning" sx={{ mt: 2 }}>Shorten the advert to 60,000 characters or fewer.</Alert>}
          {extractError && <Alert severity="error" sx={{ my: 2 }}>{extractError}</Alert>}
          {quickStatus && <Box role="status" sx={{ my: 2 }}>
            <Typography variant="body2" sx={{ mb: 1 }}>{quickStatus}</Typography><LinearProgress />
          </Box>}
          <Button type="button" onClick={() => setDetailsOpen((open) => !open)} aria-expanded={detailsOpen} aria-controls="job-details" disabled={busy} sx={{ my: 1 }}>
            {detailsOpen ? "Hide job details" : "Job details, URL or save only"}
          </Button>
          <Collapse in={detailsOpen} id="job-details">
            <Box sx={{ display: "flex", flexDirection: { xs: "column", sm: "row" }, gap: 1 }}>
              <TextField id="job-url" name="jobUrl" autoComplete="url" label="Job listing URL" fullWidth value={form.url} onChange={(e) => update("url", e.target.value)} disabled={busy} />
              <Button disabled={busy || (!form.url && !form.description)} variant="outlined" startIcon={<LinkRounded />} onClick={extract}>{extracting ? "Working…" : "Extract"}</Button>
            </Box>
            {(extracting || extractProgress === 100) && <Box aria-live="polite" sx={{ my: 2 }}>
              <Typography variant="body2" sx={{ mb: 1 }}>{extractStatus}</Typography>
              <LinearProgress variant="determinate" value={extractProgress} />
            </Box>}
          <Grid container spacing={2} sx={{ mt: .5 }}>
            <Grid size={{ xs: 12, sm: 6 }}><TextField id="job-company" name="company" autoComplete="organization" required label="Company" fullWidth value={form.company} onChange={(e) => update("company", e.target.value)} /></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><TextField id="job-role" name="role" autoComplete="organization-title" required label="Role (English)" fullWidth value={form.role} onChange={(e) => update("role", e.target.value)} /></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><TextField id="job-location" name="location" autoComplete="address-level2" label="Location" fullWidth value={form.location} onChange={(e) => update("location", e.target.value)} /></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><TextField id="job-deadline" name="deadline" autoComplete="off" label="Deadline" type="date" slotProps={{ inputLabel: { shrink: true } }} fullWidth value={form.deadline} onChange={(e) => update("deadline", e.target.value)} /></Grid>
            <Grid size={{ xs: 12 }}><TextField id="job-contact-info" name="contactInfo" autoComplete="off" label="Application contact information (English)" multiline minRows={2} fullWidth value={form.contactInfo} onChange={(e) => update("contactInfo", e.target.value)}
              helperText="Recruiter name, email, phone number, or other contact details from the advert." /></Grid>
            <Grid size={{ xs: 12 }}><TextField id="job-application-instructions" name="applicationInstructions" autoComplete="off" label="Application instructions (English)" multiline minRows={3} fullWidth value={form.applicationInstructions} onChange={(e) => update("applicationInstructions", e.target.value)}
              helperText="How to apply, required documents, reference numbers, questions, or submission requirements." /></Grid>
            <Grid size={{ xs: 12 }}><FormControlLabel control={<Checkbox id="job-requires-cover-letter" name="requiresCoverLetter"
              checked={form.requiresCoverLetter} onChange={(event) => setForm((current) => ({ ...current, requiresCoverLetter: event.target.checked }))} />}
              label="This application requires a cover letter" /></Grid>
          </Grid>
          {jobAnalysis && <Alert severity="success" sx={{ mt: 2 }}>Employer need identified: {jobAnalysis.employerProblem}</Alert>}
          <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 2 }}>
            You can save the company, role and career track without an advert. Saving without analysis does not use AI or contact the employer.
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 1, mt: 1 }}>
            <Button disabled={busy || !manualReady || pasteLength < 20} variant="outlined" onClick={submit}>Analyze &amp; save job only</Button>
            <Button disabled={busy || !manualReady} variant="contained" onClick={() => void saveWithoutAnalysis()}>Save without analysis</Button>
          </Box>
          </Collapse>
        </CardContent></Card></Grid>
        <Grid size={{ xs: 12, lg: 4 }}><Card><CardContent sx={{ p: 3 }}>
          <AutoAwesomeRounded color="primary" /><Typography variant="h6" fontWeight={750} sx={{ mt: 1 }}>Track-aware generation</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Only information belonging to the selected track—or shared transferable experience—will be used. You can edit both drafts in the document studio before you use them.</Typography>
        </CardContent></Card></Grid>
      </Grid>
    </>
  );
}
