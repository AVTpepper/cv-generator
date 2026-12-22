import { useEffect, useMemo, useRef, useState } from "react";
import { PDFDownloadLink, PDFViewer } from "@react-pdf/renderer";
import { AddRounded, AutoAwesomeRounded, DeleteOutlineRounded, DownloadRounded, EditOutlined, FormatAlignCenterRounded, FormatAlignLeftRounded, FormatAlignRightRounded, FormatBoldRounded, FormatListBulletedRounded, RefreshRounded, SaveRounded, TitleRounded, VisibilityOutlined } from "@mui/icons-material";
import { Alert, Box, Button, Card, CardContent, Checkbox, Chip, Divider, FormControlLabel, Grid, LinearProgress, MenuItem, Stack, Tab, Tabs, Typography } from "@mui/material";
import { TextField } from "../components/AccessibleTextField";
import { PageHeader } from "../components/PageHeader";
import { CvPdf } from "../components/CvPdf";
import { useAppStore } from "../store/AppStore";
import type { DocumentDraft, Language } from "../types";
import { useAuth } from "../auth/AuthContext";
import { callAi } from "../lib/ai";
import { friendlyError } from "../lib/errors";
import { cleanDocumentText, cleanSectionContent } from "../lib/documentText";
import { useSearchParams } from "react-router-dom";

const languages: Language[] = ["English", "Swedish", "Danish", "Norwegian"];
const compactFilePart = (value: string) => value.trim().replace(/[^\p{L}\p{N}]+/gu, "");
const documentTypeName = (type: DocumentDraft["type"]) =>
  type === "cv" ? "CV" : type === "coverLetter" ? "CoverLetter" : type === "email" ? "EmailOutreach" : "ApplicationAnswer";
const buildDocumentFileName = (draft: Pick<DocumentDraft, "type" | "title" | "candidateName">, company: string, fallbackName: string) =>
  [
    documentTypeName(draft.type),
    compactFilePart(draft.title) || "ProfessionalTitle",
    compactFilePart(company) || "Company",
    compactFilePart(draft.candidateName || fallbackName) || "Candidate"
  ].join("-");
const normalizeDocumentText = (value: string) => cleanDocumentText(value.replace(/[–—]/g, "-"));
const sectionEditorRows = (content: string, sectionId: string) => {
  const wrappedLines = content.split("\n").reduce((rows, line) => rows + Math.max(1, Math.ceil(line.length / 72)), 0);
  return Math.min(12, Math.max(sectionId === "experience" ? 7 : 3, wrappedLines));
};
export function Documents() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get("applicationId");
  const workspaceTab = searchParams.get("view") === "documents" ? "documents" : "studio";
  const { currentDraft, updateDraft, deleteDocument, applications, profileItems, tracks, updateTrack, personalDetails, documents, loading } = useAppStore();
  const { user } = useAuth();
  const candidateName = personalDetails.fullName || user?.displayName || user?.email?.split("@")[0] || "";
  const [manualApplicationId, setApplicationId] = useState("");
  const [docType, setDocType] = useState<typeof currentDraft.type>("cv");
  const [language, setLanguage] = useState<Language>(() =>
    languages.find((item) => item === searchParams.get("language")) ?? "English"
  );
  const [applicationQuestions, setApplicationQuestions] = useState([""]);
  const [generating, setGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState(0);
  const [generationStatus, setGenerationStatus] = useState("");
  const [generationError, setGenerationError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [savingVersion, setSavingVersion] = useState(false);
  const [saveProgress, setSaveProgress] = useState(0);
  const [saveStatus, setSaveStatus] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [previewedVersion, setPreviewedVersion] = useState<DocumentDraft | null>(null);
  const [regeneratingSectionId, setRegeneratingSectionId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [applyingFeedback, setApplyingFeedback] = useState(false);
  const [feedbackProgress, setFeedbackProgress] = useState(0);
  const [feedbackStatus, setFeedbackStatus] = useState("");
  const [titleSuggestions, setTitleSuggestions] = useState<string[]>([]);
  const [suggestingTitles, setSuggestingTitles] = useState(false);
  const [workingDraft, setWorkingDraft] = useState<DocumentDraft>(currentDraft);
  const generatedBaseline = useRef("");
  const sectionInputs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const [template, setTemplate] = useState("Scandinavian Minimal");
  const studioApplications = applications.filter((application) =>
    application.status === "Job added" || application.status === "Documents generated"
  );
  const applicationId = requestedId !== null
    ? studioApplications.find((application) => application.id === requestedId)?.id ?? ""
    : studioApplications.find((application) => application.id === manualApplicationId)?.id ?? studioApplications[0]?.id ?? "";
  const requestedApplication = applications.find((application) => application.id === requestedId);
  const knownSubmittedIds = new Set(applications.flatMap((application) => application.submittedDocumentIds ?? []));
  const usedDocuments = documents.filter((document) =>
    knownSubmittedIds.has(document.id) && (requestedId === null || document.applicationId === requestedId)
  );
  const preserveUnsavedDraft = workspaceTab === "studio" && dirty && workingDraft.applicationId !== applicationId;
  const destinationUnavailable = requestedId !== null &&
    (workspaceTab === "studio" ? !applicationId : !requestedApplication);
  function openStudio(id?: string) {
    const next = new URLSearchParams(searchParams);
    next.delete("view"); next.delete("from");
    if (id) next.set("applicationId", id); else next.delete("applicationId");
    setSearchParams(next, { replace: true });
  }
  useEffect(() => {
    const application = applications.find((candidate) => candidate.id === applicationId);
    const preferredTemplate = tracks.find((track) => track.id === application?.trackId)?.defaultTemplate;
    if (preferredTemplate) setTemplate(preferredTemplate);
  }, [applicationId, applications, tracks]);
  useEffect(() => {
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty]);
  const matchingSavedDraft = documents.find((document) => document.applicationId === applicationId && document.type === docType);
  useEffect(() => {
    if (dirty) return;
    const selectedDraft = matchingSavedDraft ?? {
      id: "", applicationId, type: docType, language, title: "", sections: [], version: 1, createdAt: ""
    };
    setWorkingDraft(selectedDraft);
    generatedBaseline.current = selectedDraft.id ? JSON.stringify(selectedDraft.sections) : "";
  }, [applicationId, docType, matchingSavedDraft, dirty, language]);
  const activeDraft: DocumentDraft = workingDraft.id && workingDraft.applicationId === applicationId && workingDraft.type === docType
    ? workingDraft
    : matchingSavedDraft ?? {
      id: "", applicationId, type: docType, language, title: "", sections: [], version: 1, createdAt: ""
    };
  const selectedPreview = previewedVersion?.applicationId === applicationId && previewedVersion.type === docType
    ? previewedVersion : null;
  const displayDraft = selectedPreview ?? activeDraft;
  const [previewDraft, setPreviewDraft] = useState(displayDraft);
  useEffect(() => {
    if (selectedPreview) {
      setPreviewDraft(displayDraft);
      return;
    }
    const timer = window.setTimeout(() => setPreviewDraft(displayDraft), 600);
    return () => window.clearTimeout(timer);
  }, [displayDraft, selectedPreview]);
  useEffect(() => { setPreviewedVersion(null); }, [applicationId, docType]);
  const safePreviewDraft = previewDraft.applicationId === applicationId && previewDraft.id === displayDraft.id
    && previewDraft.type === docType ? previewDraft : displayDraft;
  const previewDocument = useMemo(
    () => <CvPdf draft={safePreviewDraft} candidateName={candidateName} template={safePreviewDraft.template ?? template} />,
    [candidateName, safePreviewDraft, template]
  );
  const buildContactLine = (
    trackId: string,
    links = { linkedin: personalDetails.linkedin, github: personalDetails.github, portfolio: personalDetails.portfolio, ...tracks.find((track) => track.id === trackId)?.contactLinks },
    included = { linkedin: true, github: true, portfolio: true }
  ) => {
    return [
      [personalDetails.city, personalDetails.country].filter(Boolean).join(", "),
      personalDetails.phone,
      personalDetails.email,
      included.linkedin && links?.linkedin ? `LinkedIn: ${links.linkedin}` : "",
      included.github && links?.github ? `GitHub: ${links.github}` : "",
      included.portfolio && links?.portfolio ? `Portfolio: ${links.portfolio}` : ""
    ].filter(Boolean).join(" | ");
  };
  const editSection = (id: string, content: string) => {
    setPreviewedVersion(null);
    setDirty(true); setSaveMessage(""); setSaveProgress(0); setSaveStatus("");
    setWorkingDraft((draft) => ({ ...draft, sections: draft.sections.map((section) => section.id === id ? { ...section, content } : section) }));
  };
  const editSectionStyle = (id: string, style: NonNullable<DocumentDraft["sections"][number]["style"]>) => {
    setPreviewedVersion(null); setDirty(true); setSaveMessage(""); setSaveProgress(0); setSaveStatus("");
    setWorkingDraft((draft) => ({
      ...draft,
      sections: draft.sections.map((section) => section.id === id ? { ...section, style: { ...section.style, ...style } } : section)
    }));
  };
  const applyStyleToAll = (source: DocumentDraft["sections"][number]) => {
    const style = source.style ?? { fontFamily: "Helvetica" as const, fontSize: 10, textAlign: "left" as const };
    setPreviewedVersion(null); setDirty(true); setSaveMessage(""); setSaveProgress(0); setSaveStatus("");
    setWorkingDraft((draft) => ({ ...draft, sections: draft.sections.map((section) => ({ ...section, style })) }));
  };
  const editHeader = (updates: Partial<Pick<DocumentDraft, "title" | "candidateName" | "contactLine" | "contactLinks">>) => {
    setPreviewedVersion(null);
    setDirty(true); setSaveMessage(""); setSaveProgress(0); setSaveStatus("");
    setWorkingDraft((draft) => ({ ...draft, ...updates, titleApproved: updates.title === undefined ? draft.titleApproved : false }));
  };
  const formatSection = (id: string, format: "bold" | "heading" | "bullet") => {
    const input = sectionInputs.current[id];
    const section = activeDraft.sections.find((candidate) => candidate.id === id);
    if (!input || !section) return;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? start;
    const selected = section.content.slice(start, end);
    const replacement = format === "bold"
      ? `**${selected || "bold text"}**`
      : (selected || (format === "heading" ? "Heading" : "List item")).split("\n")
        .map((line) => `${format === "heading" ? "##" : "-"} ${line.replace(/^(?:##|-)\s*/, "")}`).join("\n");
    editSection(id, `${section.content.slice(0, start)}${replacement}${section.content.slice(end)}`);
    window.requestAnimationFrame(() => { input.focus(); input.setSelectionRange(start, start + replacement.length); });
  };
  const generate = () => {
    const application = applications.find((item) => item.id === applicationId);
    const questions = applicationQuestions.map((question) => question.trim()).filter(Boolean);
    if (!application || (docType === "answer" && !questions.length)) return;
    setGenerating(true); setGenerationError(""); setGenerationProgress(10);
    setGenerationStatus("Selecting relevant facts from the application’s career track…");
    const progressTimer = window.setInterval(() => setGenerationProgress((current) => {
      const next = Math.min(current + 3, 92);
      if (next >= 84) setGenerationStatus("Validating structure and factual consistency…");
      else if (next >= 66) setGenerationStatus(`Structuring the ${docType === "cv" ? "CV sections" : "document"}…`);
      else if (next >= 42) setGenerationStatus(`Drafting in ${language}…`);
      else if (next >= 24) setGenerationStatus("Matching profile facts to the job requirements…");
      return next;
    }), 850);
    void callAi<{ data: Pick<DocumentDraft, "title" | "contactLine" | "sections" | "jobAnalysis" | "evidenceMatches" | "experienceScores" | "review"> }>("generateDocument", {
      type: docType, language,
      job: { company: application.company, role: application.role, description: application.description },
      profileItems, selectedTrackId: application.trackId, personalDetails,
      trackSettings: tracks.find((track) => track.id === application.trackId),
      ...(docType === "answer" ? { questions } : {})
    }).then((result) => {
      const normalizedResult = {
        title: normalizeDocumentText(result.data.title),
        contactLine: normalizeDocumentText(buildContactLine(application.trackId)),
        sections: result.data.sections.map((section) => {
          const title = normalizeDocumentText(section.title);
          return { ...section, title, content: cleanSectionContent(title, normalizeDocumentText(section.content)) };
        }),
        jobAnalysis: result.data.jobAnalysis,
        evidenceMatches: result.data.evidenceMatches,
        experienceScores: result.data.experienceScores,
        review: result.data.review
      };
      const nextDraft = {
        id: crypto.randomUUID(), applicationId: application.id, type: docType, language,
        title: normalizedResult.title, candidateName,
        fileName: buildDocumentFileName({ type: docType, title: normalizedResult.title, candidateName }, application.company, candidateName),
        contactLine: normalizedResult.contactLine,
        contactLinks: {
          linkedin: personalDetails.linkedin, github: personalDetails.github, portfolio: personalDetails.portfolio,
          ...tracks.find((track) => track.id === application.trackId)?.contactLinks,
          included: { linkedin: true, github: true, portfolio: true }
        },
        titleApproved: false, lifecycle: "initial" as const,
        template, sections: normalizedResult.sections, version: 1, createdAt: new Date().toISOString()
      };
      generatedBaseline.current = JSON.stringify(normalizedResult);
      setWorkingDraft(nextDraft);
      setDirty(false);
      return updateDraft(nextDraft);
    }).then(() => {
      setGenerationProgress(100); setGenerationStatus("Document generated and saved. Review every section.");
    }).catch((reason) => setGenerationError(friendlyError(reason, "The document could not be generated. Please try again.")))
      .finally(() => { window.clearInterval(progressTimer); setGenerating(false); });
  };
  const regenerateSection = (section: DocumentDraft["sections"][number]) => {
    const application = applications.find((item) => item.id === activeDraft.applicationId);
    if (!application) return;
    setRegeneratingSectionId(section.id); setGenerationError(""); setSaveMessage(""); setPreviewedVersion(null);
    void callAi<{ data: { sections: DocumentDraft["sections"] } }>("generateDocument", {
      type: activeDraft.type, language: activeDraft.language,
      job: { company: application.company, role: application.role, description: application.description },
      profileItems, selectedTrackId: application.trackId, personalDetails,
      trackSettings: tracks.find((track) => track.id === application.trackId),
      targetSection: { id: section.id, title: section.title, currentContent: section.content }
    }).then((result) => {
      const replacement = result.data.sections[0];
      if (!replacement) throw new Error("The AI did not return the requested section.");
      editSection(section.id, normalizeDocumentText(replacement.content));
    }).catch((reason) => setGenerationError(friendlyError(reason, "This section could not be regenerated. Please try again.")))
      .finally(() => setRegeneratingSectionId(null));
  };
  const applyFeedback = () => {
    const application = applications.find((item) => item.id === activeDraft.applicationId);
    if (!application || !feedback.trim()) return;
    setApplyingFeedback(true); setFeedbackProgress(8); setFeedbackStatus("Reading your feedback and the current document…");
    setGenerationError(""); setSaveMessage(""); setPreviewedVersion(null);
    const progressTimer = window.setInterval(() => setFeedbackProgress((current) => {
      const next = Math.min(current + 4, 92);
      if (next >= 76) setFeedbackStatus("Checking the revised document for accuracy…");
      else if (next >= 48) setFeedbackStatus("Rewriting the relevant sections…");
      else if (next >= 24) setFeedbackStatus("Matching your request to grounded profile facts…");
      return next;
    }), 800);
    void callAi<{ data: { title: string; sections: DocumentDraft["sections"] } }>("generateDocument", {
      type: activeDraft.type, language: activeDraft.language,
      job: { company: application.company, role: application.role, description: application.description },
      profileItems, selectedTrackId: application.trackId, personalDetails,
      trackSettings: tracks.find((track) => track.id === application.trackId),
      feedback: feedback.trim(),
      currentDocument: JSON.stringify({ title: activeDraft.title, contactLine: activeDraft.contactLine, sections: activeDraft.sections })
    }).then((result) => {
      setWorkingDraft((draft) => ({
        ...draft,
        title: normalizeDocumentText(result.data.title),
        contactLine: buildContactLine(application.trackId),
        titleApproved: result.data.title === draft.title ? draft.titleApproved : false,
        sections: result.data.sections.map((section) => ({
          ...section,
          style: section.style ?? draft.sections.find((current) => current.id === section.id)?.style,
          title: normalizeDocumentText(section.title),
          content: cleanSectionContent(normalizeDocumentText(section.title), normalizeDocumentText(section.content))
        }))
      }));
      setDirty(true); setFeedback("");
      setFeedbackProgress(100);
      setFeedbackStatus("Revision complete. Review the updated draft before saving.");
      setSaveMessage("Feedback applied to the working draft. Review the changes before saving.");
    }).catch((reason) => setGenerationError(friendlyError(reason, "The AI could not apply this feedback. Please try again.")))
      .finally(() => { window.clearInterval(progressTimer); setApplyingFeedback(false); });
  };
  const requestTitleSuggestions = () => {
    const application = applications.find((item) => item.id === activeDraft.applicationId);
    if (!application) return;
    const track = tracks.find((candidate) => candidate.id === application.trackId);
    setSuggestingTitles(true); setGenerationError(""); setTitleSuggestions([]);
    void callAi<{ data: { suggestions: string[] } }>("suggestProfessionalTitles", {
      language: activeDraft.language,
      job: { company: application.company, role: application.role, description: application.description },
      profileItems, selectedTrackId: application.trackId, approvedTitles: track?.approvedTitles ?? []
    }).then((result) => setTitleSuggestions(result.data.suggestions.map(normalizeDocumentText)))
      .catch((reason) => setGenerationError(friendlyError(reason, "Professional title suggestions could not be generated. Please try again.")))
      .finally(() => setSuggestingTitles(false));
  };
  const saveVersionAndLearn = () => {
    if (!activeDraft.id || !dirty) return;
    setSavingVersion(true); setSaveMessage(""); setSaveProgress(8);
    setSaveStatus("Preparing the edited document…");
    const progressTimer = window.setInterval(() => setSaveProgress((current) => {
      if (current < 35) {
        setSaveStatus("Saving a secure document version…");
        return Math.min(current + 5, 35);
      }
      if (current < 92) {
        setSaveStatus("Learning your writing and styling preferences…");
        return Math.min(current + 2, 92);
      }
      return current;
    }), 700);
    const edited = JSON.stringify({ candidateName: activeDraft.candidateName, title: activeDraft.title, contactLine: activeDraft.contactLine, contactLinks: activeDraft.contactLinks, sections: activeDraft.sections });
    const baseline = generatedBaseline.current || edited;
    const representativeStyle = activeDraft.sections.find((section) => section.style)?.style;
    const application = applications.find((item) => item.id === activeDraft.applicationId);
    const savedDraft: DocumentDraft = {
      ...activeDraft,
      fileName: buildDocumentFileName(activeDraft, application?.company ?? "", candidateName),
      id: crypto.randomUUID(),
      version: activeDraft.version + 1,
      lifecycle: "final",
      createdAt: new Date().toISOString()
    };
    void updateDraft(savedDraft)
      .then(async () => {
        generatedBaseline.current = edited;
        setWorkingDraft(savedDraft);
        setDirty(false);
        setSaveProgress(48);
        setSaveStatus("Version saved. Learning your preferences…");
        setSaveMessage("New version saved. Learning your writing and styling preferences…");
        try {
          await callAi("learnFromEdits", {
            generated: baseline, edited,
            styleProfile: {
              fontFamily: representativeStyle?.fontFamily ?? "Helvetica",
              fontSize: representativeStyle?.fontSize ?? 10,
              textAlign: representativeStyle?.textAlign ?? "left"
            }
          });
          setSaveProgress(100);
          setSaveStatus("Version saved and preferences learned.");
          setSaveMessage("New version saved. Your writing and styling preferences were updated.");
        } catch (reason) {
          setSaveProgress(100);
          setSaveStatus("Version saved. Preference learning could not finish.");
          setSaveMessage("New version saved. Preference learning did not finish, but your document is safe.");
          console.error("Preference learning failed after document save", reason);
        }
      })
      .catch((reason) => {
        setSaveProgress(0); setSaveStatus("");
        setGenerationError(friendlyError(reason, "This version could not be saved. Please try again."));
      })
      .finally(() => { window.clearInterval(progressTimer); setSavingVersion(false); });
  };
  const removeSavedVersion = (document: DocumentDraft) => {
    const submittedTo = applications.filter((application) => application.submittedDocumentIds?.includes(document.id));
    if (submittedTo.length) return;
    if (!window.confirm(`Permanently delete "${document.title}" version ${document.version}?`)) return;
    setGenerationError("");
    void deleteDocument(document.id)
      .catch((reason) => setGenerationError(friendlyError(reason, "This saved version could not be deleted. Please try again.")));
  };
  const editSavedAsNew = (document: DocumentDraft) => {
    setApplicationId(document.applicationId);
    setDocType(document.type);
    setTemplate(document.template ?? "Scandinavian Minimal");
    setWorkingDraft({ ...document, id: crypto.randomUUID(), version: document.version + 1, lifecycle: "final", submitted: false, createdAt: new Date().toISOString() });
    generatedBaseline.current = JSON.stringify({ candidateName: document.candidateName, title: document.title, contactLine: document.contactLine, contactLinks: document.contactLinks, sections: document.sections });
    setPreviewedVersion(null); setDirty(false); setSaveMessage("Working copy created. Make an edit, then save it as a new version.");
  };
  const filename = useMemo(() => {
    const application = applications.find((item) => item.id === displayDraft.applicationId);
    return `${buildDocumentFileName(displayDraft, application?.company ?? "", candidateName)}.pdf`;
  }, [applications, candidateName, displayDraft]);
  return (
    <>
      <PageHeader eyebrow="Document studio" title="Review every word" subtitle="Work on a private draft, then explicitly save a version when it is ready." />
      {generationError && <Alert severity="error" sx={{ mb: 2 }}>{generationError}</Alert>}
      <Box sx={{ borderBottom: 1, borderColor: "divider", mb: 2.5 }}>
        <Tabs value={workspaceTab} onChange={(_, value: "studio" | "documents") => {
          const next = new URLSearchParams(searchParams);
          if (value === "documents") next.set("view", "documents"); else next.delete("view");
          setSearchParams(next, { replace: true });
        }} aria-label="Document workspace">
          <Tab value="studio" label="Studio" />
          <Tab value="documents" label={`Documents (${usedDocuments.length})`} />
        </Tabs>
      </Box>
      {preserveUnsavedDraft ? <Alert severity="warning">
        You have unsaved edits for a different application. No draft has been switched.
        <Stack direction={{ xs: "column", sm: "row" }} sx={{ mt: 1 }} spacing={.5}>
          {studioApplications.some((item) => item.id === workingDraft.applicationId) &&
            <Button size="small" onClick={() => openStudio(workingDraft.applicationId)}>Return to unsaved draft</Button>}
          <Button size="small" onClick={() => { setDirty(false); setPreviewedVersion(null); }}>Discard edits and continue</Button>
        </Stack>
      </Alert> :
      destinationUnavailable ? <Alert severity="info">
        {loading || (searchParams.get("from") === "quick-draft" && !requestedApplication)
          ? "Waiting for this application to load."
          : "This application is no longer available in this view. It may be archived or in a different stage."}
        <Box sx={{ mt: 1 }}><Button size="small" onClick={() => openStudio()}>Browse applications</Button></Box>
      </Alert> :
      workspaceTab === "studio" ? <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 6 }} sx={{ minWidth: 0 }}><Card><CardContent sx={{ p: 3 }}>
          <TextField id="document-application" name="applicationId" select fullWidth label="Application" value={applicationId} onChange={(event) => {
            if (dirty && !window.confirm("Discard your unsaved changes and switch application?")) return;
            setDirty(false); setPreviewedVersion(null); setApplicationId(event.target.value);
            if (requestedId !== null) openStudio(event.target.value);
          }} sx={{ mb: 1.5 }}
            helperText={studioApplications.length ? "Only applications still being prepared appear here." : "Add a job, or move an application back to preparation, to generate documents."}>
            {studioApplications.map((application) => <MenuItem key={application.id} value={application.id}>{application.role} · {application.company}</MenuItem>)}
          </TextField>
          <Box sx={{ borderBottom: 1, borderColor: "divider", mb: 2 }}>
            <Tabs value={docType} onChange={(_, value: DocumentDraft["type"]) => {
              setDirty(false); setDocType(value); setPreviewedVersion(null); setSaveMessage(""); setSaveProgress(0); setSaveStatus("");
            }} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile aria-label="Document type">
              <Tab value="cv" label="CV" />
              <Tab value="coverLetter" label="Cover letters" />
              <Tab value="email" label="Email outreach" />
              <Tab value="answer" label="Application questions" />
            </Tabs>
          </Box>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mb: 2 }}>
            <TextField id="document-language" name="documentLanguage" select fullWidth label="Language" value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
              {languages.map((l) => <MenuItem value={l} key={l}>{l}</MenuItem>)}
            </TextField>
          </Stack>
          <TextField id="document-template" name="documentTemplate" select label="Black & white template" value={template} fullWidth onChange={(event) => {
            const nextTemplate = event.target.value;
            setTemplate(nextTemplate);
            const application = applications.find((candidate) => candidate.id === applicationId);
            const track = tracks.find((candidate) => candidate.id === application?.trackId);
            if (track) void updateTrack({ ...track, defaultTemplate: nextTemplate });
            if (activeDraft.id) {
              setPreviewedVersion(null); setDirty(true);
              setWorkingDraft((draft) => ({ ...draft, template: nextTemplate }));
            }
          }} sx={{ mb: 2 }}>
            {["Scandinavian Minimal", "Modern Professional", "Compact Technical"].map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
          </TextField>
          {docType === "answer" && <Box sx={{ mb: 2 }}>
            <Typography fontWeight={750} sx={{ mb: .5 }}>Application questions</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Add each question from the application form. The AI will answer using only facts from your selected career track and profile.
            </Typography>
            <Stack spacing={1.25}>
              {applicationQuestions.map((question, index) => <Stack key={index} direction="row" spacing={1} alignItems="flex-start">
                <TextField id={`application-question-${index}`} name={`applicationQuestion_${index}`} fullWidth multiline minRows={2}
                  label={`Question ${index + 1}`} placeholder="Paste the application question here"
                  value={question} onChange={(event) => setApplicationQuestions((current) =>
                    current.map((item, itemIndex) => itemIndex === index ? event.target.value : item)
                  )} />
                {applicationQuestions.length > 1 && <Button color="error" aria-label={`Remove question ${index + 1}`} sx={{ minWidth: 44, mt: .5 }}
                  onClick={() => setApplicationQuestions((current) => current.filter((_, itemIndex) => itemIndex !== index))}>
                  <DeleteOutlineRounded />
                </Button>}
              </Stack>)}
            </Stack>
            <Button size="small" startIcon={<AddRounded />} sx={{ mt: 1 }} onClick={() => setApplicationQuestions((current) => [...current, ""])}>
              Add question
            </Button>
          </Box>}
          <Button fullWidth variant="outlined" disabled={!applicationId || generating || (docType === "answer" && !applicationQuestions.some((question) => question.trim()))} startIcon={<AutoAwesomeRounded />} onClick={generate}>
            {activeDraft.id ? "Generate new document" : "Generate document"}
          </Button>
          {(generating || generationProgress === 100) && <Box aria-live="polite" sx={{ mt: 2 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", mb: .75 }}>
              <Typography variant="body2" fontWeight={650}>{generationStatus}</Typography>
              <Typography variant="body2" color="text.secondary">{generationProgress}%</Typography>
            </Box>
            <LinearProgress variant="determinate" value={generationProgress} sx={{ height: 8, borderRadius: 4 }} />
            <Typography variant="caption" color="text.secondary">Estimated progress; generation time depends on profile and job-description length.</Typography>
          </Box>}
          <Divider sx={{ my: 3 }} />
          {!!applicationId && <Box sx={{ mb: 3 }}>
            <Typography fontWeight={750} sx={{ mb: 1 }}>Saved versions</Typography>
            <Stack spacing={1}>{documents.filter((document) => document.applicationId === applicationId && document.type === docType).map((document) => {
              const submitted = applications.some((application) => application.submittedDocumentIds?.includes(document.id));
              return <Box key={document.id} sx={{ p: 1.25, border: 1, borderColor: previewedVersion?.id === document.id ? "primary.main" : "divider", borderRadius: 2 }}>
                <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
                  <Typography variant="body2" fontWeight={650} sx={{ flex: 1 }}>
                    {document.fileName || buildDocumentFileName(document, applications.find((item) => item.id === document.applicationId)?.company ?? "", candidateName)}
                  </Typography>
                  <Chip size="small" label={document.template ?? "Style not recorded"} variant="outlined" />
                  <Chip size="small" label={document.lifecycle ?? "initial"} color={document.lifecycle === "final" ? "success" : "default"} />
                  <Chip size="small" variant="outlined" label={`v${document.version}`} />
                  {submitted && <Chip size="small" color="primary" label="Submitted - locked" />}
                </Box>
                <Typography variant="caption" color="text.secondary">{document.type} · {new Date(document.createdAt).toLocaleString("sv-SE")}</Typography>
                <Stack direction="row" spacing={.5} useFlexGap sx={{ mt: .75, flexWrap: "wrap" }}>
                  <Button size="small" startIcon={<VisibilityOutlined />} onClick={() => { setPreviewedVersion(document); setTemplate(document.template ?? template); }}>Preview</Button>
                  <Button size="small" startIcon={<EditOutlined />} onClick={() => editSavedAsNew(document)}>Edit as new version</Button>
                  <Button color="error" disabled={submitted} size="small" aria-label={`Delete ${document.title} version ${document.version}`} startIcon={<DeleteOutlineRounded />} onClick={() => removeSavedVersion(document)}>Delete</Button>
                </Stack>
              </Box>;
            })}</Stack>
            {!documents.some((document) => document.applicationId === applicationId && document.type === docType) &&
              <Typography variant="body2" color="text.secondary">No saved {documentTypeName(docType)} versions for this application yet.</Typography>}
          </Box>}
          {previewedVersion && <Alert severity="info" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => setPreviewedVersion(null)}>Return to working draft</Button>}>
            Read-only preview of a saved version. Choose "Edit as new version" to make changes without altering its history.
          </Alert>}
          {!activeDraft.id && <Typography color="text.secondary">No document has been generated yet.</Typography>}
          {activeDraft.id && <>
            <Alert severity={activeDraft.titleApproved ? "success" : "warning"} sx={{ mb: 2 }}
              action={!activeDraft.titleApproved ? <Button disabled={Boolean(previewedVersion)} color="inherit" size="small" onClick={() => {
                const application = applications.find((candidate) => candidate.id === activeDraft.applicationId);
                const track = tracks.find((candidate) => candidate.id === application?.trackId);
                setDirty(true);
                setWorkingDraft((draft) => ({ ...draft, titleApproved: true }));
                if (track && !track.approvedTitles?.includes(activeDraft.title)) {
                  void updateTrack({ ...track, approvedTitles: [...(track.approvedTitles ?? []), activeDraft.title] });
                }
              }}>Approve title</Button> : undefined}>
              {activeDraft.titleApproved ? "Professional title approved." : "AI-suggested professional title - review and approve it before saving the final version."}
            </Alert>
            <TextField disabled={Boolean(previewedVersion)} id="document-candidate-name" name="candidateName" fullWidth label="Name shown on this CV" value={activeDraft.candidateName ?? candidateName} onChange={(event) => editHeader({ candidateName: event.target.value })} sx={{ mb: 2 }}
              helperText="This changes the current document only. Your Master Profile remains unchanged." />
            <TextField disabled={Boolean(previewedVersion)} id="document-professional-title" name="professionalTitle" fullWidth label="Professional title" value={activeDraft.title} onChange={(event) => editHeader({ title: event.target.value })} sx={{ mb: 2 }} />
            <Button disabled={Boolean(previewedVersion) || suggestingTitles} size="small" startIcon={<AutoAwesomeRounded />} onClick={requestTitleSuggestions} sx={{ mb: 1 }}>
              {suggestingTitles ? "Finding titles..." : "Suggest more professional titles"}
            </Button>
            {!!titleSuggestions.length && <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
              {titleSuggestions.map((suggestion) => <Chip key={suggestion} clickable label={suggestion} onClick={() => { editHeader({ title: suggestion }); setTitleSuggestions([]); }} />)}
            </Stack>}
            <TextField disabled={Boolean(previewedVersion)} id="document-contact-line" name="contactLine" fullWidth label="Contact line" value={activeDraft.contactLine ?? ""} onChange={(event) => editHeader({ contactLine: event.target.value })}
              helperText="You can edit the final line directly, or manage its links below." sx={{ mb: 1.5 }} />
            <Box sx={{ p: 1.5, mb: 2, border: 1, borderColor: "divider", borderRadius: 2 }}>
              <Typography variant="subtitle2" fontWeight={750} sx={{ mb: 1 }}>Contact links for this CV</Typography>
              {(["linkedin", "github", "portfolio"] as const).map((kind) => {
                const application = applications.find((candidate) => candidate.id === activeDraft.applicationId);
                const defaults = {
                  linkedin: personalDetails.linkedin, github: personalDetails.github, portfolio: personalDetails.portfolio,
                  ...tracks.find((track) => track.id === application?.trackId)?.contactLinks
                };
                const links = { ...defaults, ...activeDraft.contactLinks };
                const included = activeDraft.contactLinks?.included ?? { linkedin: true, github: true, portfolio: true };
                const label = kind === "linkedin" ? "LinkedIn" : kind === "github" ? "GitHub" : "Portfolio website";
                return <Stack key={kind} direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }} sx={{ mb: 1 }}>
                  <FormControlLabel sx={{ minWidth: 125, m: 0 }} control={<Checkbox id={`document-contact-include-${kind}`} name={`documentContactInclude_${kind}`} disabled={Boolean(previewedVersion) || !links[kind]} checked={Boolean(links[kind]) && included[kind]} onChange={(event) => {
                    const nextIncluded = { ...included, [kind]: event.target.checked };
                    editHeader({
                      contactLinks: { ...links, included: nextIncluded },
                      contactLine: buildContactLine(application?.trackId ?? "", links, nextIncluded)
                    });
                  }} />} label={label} />
                  <TextField id={`document-contact-${kind}`} name={`documentContact_${kind}`} disabled={Boolean(previewedVersion)} size="small" fullWidth label={`${label} URL`} value={links[kind] ?? ""} onChange={(event) => {
                    const nextLinks = { ...links, [kind]: event.target.value, included };
                    editHeader({
                      contactLinks: nextLinks,
                      contactLine: buildContactLine(application?.trackId ?? "", nextLinks, included)
                    });
                  }} />
                </Stack>;
              })}
              <Typography variant="caption" color="text.secondary">Clear a URL or untick it to remove that link from this CV. These choices do not delete links from your career track.</Typography>
            </Box>
          {activeDraft.id && <Box sx={{ p: 2, mb: 2.5, border: 1, borderColor: "divider", borderRadius: 2 }}>
            <Typography fontWeight={750}>Give the AI feedback</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Describe what to change. The AI will revise this working draft while keeping every claim grounded in your Master Profile.</Typography>
            <TextField disabled={Boolean(previewedVersion) || applyingFeedback} id="document-feedback" name="documentFeedback" fullWidth multiline minRows={2}
              placeholder='For example: "Make the summary less formal, keep both relevant projects, and shorten the oldest role."' value={feedback} onChange={(event) => setFeedback(event.target.value)} />
            {applyingFeedback ? <Box aria-live="polite" sx={{ mt: 1.5 }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, mb: .75 }}>
                <Typography variant="body2" fontWeight={650}>{feedbackStatus}</Typography>
                <Typography variant="body2" color="text.secondary">{feedbackProgress}%</Typography>
              </Box>
              <LinearProgress variant="determinate" value={feedbackProgress} sx={{ height: 9, borderRadius: 5 }} />
              <Typography variant="caption" color="text.secondary">Estimated progress; longer documents and detailed revision requests may take more time.</Typography>
            </Box> : <Button disabled={Boolean(previewedVersion) || !feedback.trim()} variant="outlined" startIcon={<RefreshRounded />} sx={{ mt: 1.5 }} onClick={applyFeedback}>
              Revise CV from feedback
            </Button>}
          </Box>}
          {activeDraft.id && activeDraft.review && <Box sx={{ p: 2, mb: 2.5, border: 1, borderColor: "divider", borderRadius: 2 }}>
            <Typography fontWeight={750}>Decision report</Typography>
            <Stack direction="row" spacing={1} sx={{ my: 1.25 }}>
              <Chip color={activeDraft.review.recruiterScore >= 75 ? "success" : "warning"} label={`Recruiter ${activeDraft.review.recruiterScore}/100`} />
              <Chip color={activeDraft.review.atsScore >= 75 ? "success" : "warning"} label={`ATS ${activeDraft.review.atsScore}/100`} />
              <Chip color={activeDraft.review.supportedClaims ? "success" : "error"} label={activeDraft.review.supportedClaims ? "Claims supported" : "Review claims"} />
            </Stack>
            {activeDraft.jobAnalysis?.employerProblem && <Typography variant="body2"><strong>Employer problem:</strong> {activeDraft.jobAnalysis.employerProblem}</Typography>}
            <Typography variant="body2" sx={{ mt: 1 }}><strong>Evidence:</strong> {activeDraft.evidenceMatches?.filter((match) => match.strength !== "none").length ?? 0} requirements matched; {activeDraft.review.missingRequirements.length} unsupported or missing.</Typography>
            {!!activeDraft.review.missingRequirements.length && <Alert severity="warning" sx={{ mt: 1 }}>Not evidenced: {activeDraft.review.missingRequirements.join(", ")}</Alert>}
            {!!activeDraft.review.warnings.length && <Alert severity="info" sx={{ mt: 1 }}>{activeDraft.review.warnings.join(" ")}</Alert>}
            {!!activeDraft.experienceScores?.length && <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.25 }}>
              Highest relevance: {[...activeDraft.experienceScores].sort((a, b) => b.score - a.score).slice(0, 3).map((item) => `${item.title} (${item.score})`).join(" · ")}
            </Typography>}
          </Box>}
          <Stack spacing={2.5}>{activeDraft.sections.map((section) => <Box key={section.id}>
            <Box sx={{ display: "flex", alignItems: "center", gap: .5, mb: 1, flexWrap: "wrap" }}>
              <Typography fontWeight={750} sx={{ flex: 1 }}>{section.title}</Typography>
              <Button disabled={Boolean(previewedVersion) || Boolean(regeneratingSectionId)} size="small" startIcon={<RefreshRounded />} onClick={() => regenerateSection(section)}>
                {regeneratingSectionId === section.id ? "Regenerating..." : "Regenerate"}
              </Button>
              <Button disabled={Boolean(previewedVersion)} size="small" startIcon={<FormatBoldRounded />} onClick={() => formatSection(section.id, "bold")}>Bold</Button>
              <Button disabled={Boolean(previewedVersion)} size="small" startIcon={<TitleRounded />} onClick={() => formatSection(section.id, "heading")}>Heading</Button>
              <Button disabled={Boolean(previewedVersion)} size="small" startIcon={<FormatListBulletedRounded />} onClick={() => formatSection(section.id, "bullet")}>List</Button>
            </Box>
            <Stack direction="row" spacing={.75} alignItems="center" flexWrap="wrap" useFlexGap sx={{ p: 1, mb: 1, bgcolor: "action.hover", borderRadius: 2 }}>
              <TextField id={`section-font-${section.id}`} name={`sectionFont_${section.id}`} disabled={Boolean(previewedVersion)} select size="small" label="Font" value={section.style?.fontFamily ?? "Helvetica"} sx={{ minWidth: 135 }}
                onChange={(event) => editSectionStyle(section.id, { fontFamily: event.target.value as "Helvetica" | "Times-Roman" | "Courier" })}>
                <MenuItem value="Helvetica">Helvetica</MenuItem><MenuItem value="Times-Roman">Times</MenuItem><MenuItem value="Courier">Courier</MenuItem>
              </TextField>
              <TextField id={`section-size-${section.id}`} name={`sectionSize_${section.id}`} disabled={Boolean(previewedVersion)} select size="small" label="Size" value={section.style?.fontSize ?? 10} sx={{ width: 82 }}
                onChange={(event) => editSectionStyle(section.id, { fontSize: Number(event.target.value) })}>
                {[8, 9, 10, 11, 12, 14, 16].map((size) => <MenuItem value={size} key={size}>{size}</MenuItem>)}
              </TextField>
              <Button disabled={Boolean(previewedVersion)} size="small" aria-label="Align left" variant={(section.style?.textAlign ?? "left") === "left" ? "contained" : "text"} onClick={() => editSectionStyle(section.id, { textAlign: "left" })}><FormatAlignLeftRounded /></Button>
              <Button disabled={Boolean(previewedVersion)} size="small" aria-label="Align center" variant={section.style?.textAlign === "center" ? "contained" : "text"} onClick={() => editSectionStyle(section.id, { textAlign: "center" })}><FormatAlignCenterRounded /></Button>
              <Button disabled={Boolean(previewedVersion)} size="small" aria-label="Align right" variant={section.style?.textAlign === "right" ? "contained" : "text"} onClick={() => editSectionStyle(section.id, { textAlign: "right" })}><FormatAlignRightRounded /></Button>
              <Button disabled={Boolean(previewedVersion)} size="small" onClick={() => applyStyleToAll(section)}>Apply to all</Button>
            </Stack>
            <TextField disabled={Boolean(previewedVersion)} inputRef={(element) => { sectionInputs.current[section.id] = element; }} id={`document-section-${section.id}`} name={`documentSection_${section.id}`}
              fullWidth multiline minRows={sectionEditorRows(section.content, section.id)} maxRows={16} value={section.content}
              onChange={(e) => editSection(section.id, e.target.value)}
              helperText="Select text and use the formatting buttons. **Bold**, ## headings, and - lists appear in the PDF." />
          </Box>)}</Stack>
          {activeDraft.id && <Box sx={{ mt: 3 }}>
            <Button fullWidth variant="contained" startIcon={<SaveRounded />} disabled={Boolean(previewedVersion) || !dirty || savingVersion || !activeDraft.titleApproved} onClick={saveVersionAndLearn}>
              {savingVersion ? "Saving version…" : "Save version and learn from edits"}
            </Button>
            <Box aria-live="polite" sx={{ mt: 1.5, p: 1.5, border: 1, borderColor: "divider", bgcolor: "action.hover", borderRadius: 2 }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, mb: .75 }}>
                <Typography variant="body2" fontWeight={650}>{saveStatus || (dirty ? "Ready to save this version." : "No unsaved changes.")}</Typography>
                <Typography variant="body2" color="text.secondary">{saveProgress}%</Typography>
              </Box>
              <LinearProgress color={saveProgress === 100 ? "success" : "primary"} variant="determinate" value={saveProgress} sx={{ height: 10, borderRadius: 5 }} />
              <Typography variant="caption" color="text.secondary">Your document is stored before preference learning begins.</Typography>
            </Box>
            <Typography variant="caption" color="text.secondary">Edits stay in this browser until you save. Saving creates a final version and teaches the AI your writing and formatting preferences.</Typography>
            {saveMessage && <Alert severity="success" sx={{ mt: 1 }}>{saveMessage}</Alert>}
          </Box>}
          </>}
        </CardContent></Card></Grid>
        <Grid size={{ xs: 12, lg: 6 }} sx={{ minWidth: 0 }}><Box sx={{ position: { lg: "sticky" }, top: 88 }}>
          <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: .75, mb: 1.5 }}><Typography fontWeight={750} sx={{ flex: 1 }}>A4 preview</Typography><Chip label={template} size="small" />
            {displayDraft.id ? <PDFDownloadLink document={previewDocument} fileName={filename} style={{ textDecoration: "none" }}>
              {({ loading }) => <Button startIcon={<DownloadRounded />} disabled={loading}>{loading ? "Preparing…" : "Download PDF"}</Button>}
            </PDFDownloadLink> : <Button startIcon={<DownloadRounded />} disabled>Download PDF</Button>}</Box>
          <Box sx={{ bgcolor: "#ddd", p: { xs: 1, sm: 2 }, borderRadius: 3, overflow: "hidden" }}>
            {displayDraft.id ? <PDFViewer width="100%" height="760" showToolbar={false}>
              {previewDocument}
            </PDFViewer> : <Box sx={{ height: 480, display: "grid", placeItems: "center", bgcolor: "background.paper" }}>
              <Typography color="text.secondary">Generate a document to see its paginated preview.</Typography>
            </Box>}
          </Box>
        </Box></Grid>
      </Grid> : <Stack spacing={2}>
        {!usedDocuments.length && <Alert severity="info">
          No used documents yet. When you mark an application as Applied and select the exact files you submitted, they will appear here.
        </Alert>}
        {usedDocuments.map((document) => {
          const application = applications.find((candidate) =>
            candidate.id === document.applicationId && candidate.submittedDocumentIds?.includes(document.id)
          );
          if (!application) return null;
          const archivedFilename = `${buildDocumentFileName(document, application.company, candidateName)}.pdf`;
          return <Card key={document.id}><CardContent sx={{ p: 2.5 }}>
            <Box sx={{ display: "flex", gap: 2, alignItems: "center", flexWrap: "wrap" }}>
              <Box sx={{ flex: "1 1 14rem", minWidth: 0 }}>
                <Typography fontWeight={750}>{document.fileName || archivedFilename.replace(/\.pdf$/, "")}</Typography>
                <Typography variant="body2" color="text.secondary">{application.role} · {application.company}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {documentTypeName(document.type)} · version {document.version} · used {new Date(application.statusChangedAt ?? application.createdAt).toLocaleString("sv-SE")}
                </Typography>
              </Box>
              <Chip color="primary" label="Used in application" />
              <PDFDownloadLink document={<CvPdf draft={document} candidateName={candidateName} template={document.template ?? "Scandinavian Minimal"} />} fileName={archivedFilename} style={{ textDecoration: "none" }}>
                {({ loading }) => <Button variant="outlined" startIcon={<DownloadRounded />} disabled={loading}>{loading ? "Preparing…" : "Download PDF"}</Button>}
              </PDFDownloadLink>
            </Box>
          </CardContent></Card>;
        })}
      </Stack>}
    </>
  );
}
