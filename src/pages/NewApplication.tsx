import { useState } from "react";
import { Alert, Box, Button, Card, CardContent, Checkbox, FormControlLabel, Grid, LinearProgress, MenuItem, Typography } from "@mui/material";
import { TextField } from "../components/AccessibleTextField";
import { AutoAwesomeRounded, LinkRounded } from "@mui/icons-material";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import { useAppStore } from "../store/AppStore";
import { callAi } from "../lib/ai";
import { friendlyError } from "../lib/errors";
import type { JobAnalysis } from "../types";

export function NewApplication() {
  const { addApplication, tracks } = useAppStore();
  const navigate = useNavigate();
  const [extracting, setExtracting] = useState(false);
  const [extractProgress, setExtractProgress] = useState(0);
  const [extractStatus, setExtractStatus] = useState("");
  const [extractError, setExtractError] = useState("");
  const [jobAnalysis, setJobAnalysis] = useState<JobAnalysis | undefined>();
  const [form, setForm] = useState({
    company: "", role: "", location: "", url: "", description: "", trackId: "", deadline: "",
    contactInfo: "", applicationInstructions: "", requiresCoverLetter: false
  });
  const update = (key: string, value: string) => setForm((old) => ({ ...old, [key]: value }));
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
          ...form,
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
      <PageHeader eyebrow="New opportunity" title="Add a job" subtitle="Save the complete advert first. You can create tailored documents when you're ready." />
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 8 }}><Card><CardContent sx={{ p: { xs: 2, sm: 4 } }}>
          <Typography variant="h6" fontWeight={750} sx={{ mb: 2 }}>Paste a listing</Typography>
          <Box sx={{ display: "flex", flexDirection: { xs: "column", sm: "row" }, gap: 1 }}><TextField id="job-url" name="jobUrl" autoComplete="url" label="Job listing URL" fullWidth value={form.url} onChange={(e) => update("url", e.target.value)} />
            <Button disabled={extracting || (!form.url && !form.description)} variant="outlined" startIcon={<LinkRounded />} onClick={extract}>{extracting ? "Extracting…" : "Extract"}</Button></Box>
          <Alert severity="info" sx={{ my: 2 }}>Some job sites block automatic extraction. Pasting the advert below is always the reliable option.</Alert>
          {extractError && <Alert severity="error" sx={{ mb: 2 }}>{extractError}</Alert>}
          {(extracting || extractProgress === 100) && <Box aria-live="polite" sx={{ mb: 2 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", mb: .75 }}>
              <Typography variant="body2" fontWeight={650}>{extractStatus}</Typography>
              <Typography variant="body2" color="text.secondary">{extractProgress}%</Typography>
            </Box>
            <LinearProgress variant="determinate" value={extractProgress} sx={{ height: 8, borderRadius: 4 }} />
            <Typography variant="caption" color="text.secondary">Estimated progress; listing access and AI response times vary.</Typography>
          </Box>}
          <TextField id="job-description" name="jobDescription" autoComplete="off" label="Job description (English, followed by original in parentheses)" multiline minRows={9} fullWidth value={form.description} onChange={(e) => update("description", e.target.value)} />
          <Grid container spacing={2} sx={{ mt: .5 }}>
            <Grid size={{ xs: 12, sm: 6 }}><TextField id="job-company" name="company" autoComplete="organization" required label="Company" fullWidth value={form.company} onChange={(e) => update("company", e.target.value)} /></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><TextField id="job-role" name="role" autoComplete="organization-title" required label="Role (English)" fullWidth value={form.role} onChange={(e) => update("role", e.target.value)} /></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><TextField id="job-location" name="location" autoComplete="address-level2" label="Location" fullWidth value={form.location} onChange={(e) => update("location", e.target.value)} /></Grid>
            <Grid size={{ xs: 12, sm: 6 }}><TextField id="job-deadline" name="deadline" autoComplete="off" label="Deadline" type="date" slotProps={{ inputLabel: { shrink: true } }} fullWidth value={form.deadline} onChange={(e) => update("deadline", e.target.value)} /></Grid>
            <Grid size={{ xs: 12 }}><TextField id="job-track" name="trackId" autoComplete="off" select required label="Career track" fullWidth value={form.trackId} onChange={(e) => update("trackId", e.target.value)}
              helperText={tracks.length ? "AI will only use facts assigned to this track." : "Create a career track in Master profile first."}>
              {tracks.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
            </TextField></Grid>
            <Grid size={{ xs: 12 }}><TextField id="job-contact-info" name="contactInfo" autoComplete="off" label="Application contact information (English)" multiline minRows={2} fullWidth value={form.contactInfo} onChange={(e) => update("contactInfo", e.target.value)}
              helperText="Recruiter name, email, phone number, or other contact details from the advert." /></Grid>
            <Grid size={{ xs: 12 }}><TextField id="job-application-instructions" name="applicationInstructions" autoComplete="off" label="Application instructions (English)" multiline minRows={3} fullWidth value={form.applicationInstructions} onChange={(e) => update("applicationInstructions", e.target.value)}
              helperText="How to apply, required documents, reference numbers, questions, or submission requirements." /></Grid>
            <Grid size={{ xs: 12 }}><FormControlLabel control={<Checkbox id="job-requires-cover-letter" name="requiresCoverLetter"
              checked={form.requiresCoverLetter} onChange={(event) => setForm((current) => ({ ...current, requiresCoverLetter: event.target.checked }))} />}
              label="This application requires a cover letter" /></Grid>
          </Grid>
          {jobAnalysis && <Alert severity="success" sx={{ mt: 2 }}>Employer need identified: {jobAnalysis.employerProblem}</Alert>}
          <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 3 }}><Button disabled={extracting || !form.company || !form.role || !form.trackId || form.description.trim().length < 20} variant="contained" onClick={submit}>Analyze & save job</Button></Box>
        </CardContent></Card></Grid>
        <Grid size={{ xs: 12, lg: 4 }}><Card><CardContent sx={{ p: 3 }}>
          <AutoAwesomeRounded color="primary" /><Typography variant="h6" fontWeight={750} sx={{ mt: 1 }}>Track-aware generation</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Only information belonging to the selected track—or shared transferable experience—will be used. You choose the output language later.</Typography>
        </CardContent></Card></Grid>
      </Grid>
    </>
  );
}
