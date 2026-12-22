import { useEffect, useMemo, useRef, useState } from "react";
import { AddRounded, CheckRounded, CloudUploadOutlined, DeleteOutlineRounded, EditOutlined } from "@mui/icons-material";
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Card, CardContent, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Drawer, FormControlLabel, Grid, IconButton, LinearProgress, MenuItem, Stack, Tooltip, Typography } from "@mui/material";
import { TextField } from "../components/AccessibleTextField";
import { ExpandMoreRounded } from "@mui/icons-material";
import { PageHeader } from "../components/PageHeader";
import { useAppStore } from "../store/AppStore";
import type { ProfileItem } from "../types";
import { extractTextFromFile } from "../lib/pdf";
import { callAi } from "../lib/ai";
import { storage } from "../lib/firebase";
import { useAuth } from "../auth/AuthContext";
import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { friendlyError } from "../lib/errors";

export function Profile() {
  type ImportedItem = ProfileItem & { action?: "add" | "update" | "duplicate" | "conflict"; existingId?: string; reason?: string };
  const { profileItems, addProfileItem, updateProfileItem, deleteProfileItem, tracks, addTrack, updateTrack, personalDetails, savePersonalDetails, sourceCvs, addSourceCv, deleteSourceCv, importChanges, recordImportChange, undoImportChange } = useAppStore();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [trackOpen, setTrackOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importTrackId, setImportTrackId] = useState("");
  const [importText, setImportText] = useState("");
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [importedItems, setImportedItems] = useState<ImportedItem[]>([]);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importStatus, setImportStatus] = useState("");
  const [importError, setImportError] = useState("");
  const [trackName, setTrackName] = useState("");
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [trackLinks, setTrackLinks] = useState({ github: "", portfolio: "", linkedin: "" });
  const [trackTitles, setTrackTitles] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState("all");
  const [trackFilter, setTrackFilter] = useState("all");
  const [sortBy, setSortBy] = useState("type");
  const [personal, setPersonal] = useState(personalDetails);
  const [personalSaved, setPersonalSaved] = useState(false);
  const importProgressRef = useRef<HTMLDivElement | null>(null);
  const importScrollDone = useRef(false);
  const [item, setItem] = useState({ kind: "experience", title: "", organization: "", startDate: "", endDate: "", description: "", trackIds: [] as string[], shared: false, trackDescriptions: {} as Record<string, string> });
  const emptyItem = () => ({ kind: "experience", title: "", organization: "", startDate: "", endDate: "", description: "", trackIds: [] as string[], shared: false, trackDescriptions: {} as Record<string, string> });
  const save = () => {
    const profileItem = { ...item, id: editingId ?? crypto.randomUUID(), kind: item.kind as ProfileItem["kind"] };
    void (editingId ? updateProfileItem(profileItem) : addProfileItem(profileItem)).then(() => {
      setOpen(false); setEditingId(null); setItem(emptyItem());
    });
  };
  const acceptImportedItem = async (entry: ImportedItem) => {
    if (entry.action === "duplicate") {
      setImportedItems((items) => items.filter((candidate) => candidate.id !== entry.id));
      return;
    }
    const { action: _action, existingId: _existingId, reason: _reason, ...itemToSave } = entry;
    void _action; void _existingId; void _reason;
    const profileItem = { ...itemToSave, id: entry.existingId || entry.id };
    const before = entry.existingId ? profileItems.find((candidate) => candidate.id === entry.existingId) : undefined;
    await (entry.existingId ? updateProfileItem(profileItem) : addProfileItem(profileItem));
    await recordImportChange({
      id: crypto.randomUUID(), trackId: importTrackId, itemId: profileItem.id,
      action: before ? "update" : "add", before, after: profileItem, createdAt: new Date().toISOString()
    });
    setImportedItems((items) => items.filter((candidate) => candidate.id !== entry.id));
  };
  const retainSourceCv = async () => {
    if (!sourceFile || !storage || !user || !importTrackId) return;
    if (sourceCvs.filter((source) => source.trackId === importTrackId).length >= 4) {
      throw new Error("This career track already has the maximum of four saved source CVs. Delete one before importing another.");
    }
    const id = crypto.randomUUID();
    const storagePath = `users/${user.uid}/source-cvs/${importTrackId}/${id}-${sourceFile.name}`;
    await uploadBytes(ref(storage, storagePath), sourceFile, { contentType: sourceFile.type || "application/pdf" });
    await addSourceCv({ id, trackId: importTrackId, fileName: sourceFile.name, storagePath, createdAt: new Date().toISOString() });
    setSourceFile(null);
  };
  const visibleItems = useMemo(() => profileItems
    .filter((profile) => kindFilter === "all" || profile.kind === kindFilter)
    .filter((profile) => trackFilter === "all" || profile.shared || profile.trackIds.includes(trackFilter))
    .sort((a, b) => {
      if (sortBy === "newest") return (b.startDate ?? "").localeCompare(a.startDate ?? "");
      if (sortBy === "title") return a.title.localeCompare(b.title);
      return a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title);
    }), [profileItems, kindFilter, trackFilter, sortBy]);
  const groupedItems = useMemo(() => visibleItems.reduce<Record<string, ProfileItem[]>>((groups, profile) => {
    (groups[profile.kind] ??= []).push(profile);
    return groups;
  }, {}), [visibleItems]);
  useEffect(() => setPersonal(personalDetails), [personalDetails]);
  useEffect(() => {
    if (!importing || importProgress < 40 || importScrollDone.current) return;
    importScrollDone.current = true;
    window.requestAnimationFrame(() => importProgressRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }, [importing, importProgress]);
  return (
    <>
      <PageHeader eyebrow="Your source of truth" title="Master profile" subtitle="Keep everything once. Career tracks help AI select only what genuinely belongs."
        action={<Box sx={{ display: "flex", flexDirection: { xs: "column", sm: "row" }, gap: 1 }}><Button disabled={!tracks.length} startIcon={<CloudUploadOutlined />} variant="outlined" onClick={(event) => {
          event.currentTarget.blur();
          setImportProgress(0); setImportStatus(""); setImportError(""); setImportedItems([]); setImportOpen(true);
        }}>Import CV</Button><Button disabled={!tracks.length} startIcon={<AddRounded />} variant="contained" onClick={(event) => {
          event.currentTarget.blur(); setEditingId(null); setItem(emptyItem()); setOpen(true);
        }}>Add item</Button></Box>} />
      <Card sx={{ mb: 2.5 }}><CardContent sx={{ p: 3 }}>
        <Box sx={{ display: "flex", alignItems: "center", mb: 2 }}><Box sx={{ flex: 1 }}>
          <Typography variant="h6" fontWeight={750}>Personal details</Typography>
          <Typography variant="body2" color="text.secondary">Shared identity and default contact links. Career-track links can override these defaults.</Typography>
        </Box>{personalSaved && <Chip color="success" size="small" label="Saved" />}</Box>
        <Grid container spacing={1.5}>
          {([
            ["fullName", "Full name"], ["city", "City"], ["country", "Country"],
            ["phone", "Phone"], ["email", "Email"], ["linkedin", "LinkedIn URL"],
            ["github", "GitHub URL"], ["portfolio", "Portfolio website"]
          ] as const).map(([field, label]) => <Grid size={{ xs: 12, sm: field === "fullName" ? 12 : 6 }} key={field}>
            <TextField id={`personal-${field}`} name={field} type={field === "email" ? "email" : "text"} fullWidth label={label} value={personal[field]}
              onChange={(event) => { setPersonal({ ...personal, [field]: event.target.value }); setPersonalSaved(false); }} />
          </Grid>)}
        </Grid>
        <Button variant="contained" sx={{ mt: 2 }} onClick={() => void savePersonalDetails(personal).then(() => setPersonalSaved(true))}>Save personal details</Button>
      </CardContent></Card>
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 4 }}><Card><CardContent sx={{ p: 3 }}>
          <Box sx={{ display: "flex", alignItems: "center" }}><Box sx={{ flex: 1 }}><Typography variant="h6" fontWeight={750}>Career tracks</Typography><Typography variant="body2" color="text.secondary">One profile, distinct directions.</Typography></Box>
            <Button size="small" disabled={tracks.length >= 5} onClick={(event) => {
              event.currentTarget.blur(); setEditingTrackId(null); setTrackName(""); setTrackLinks({ github: "", portfolio: "", linkedin: "" }); setTrackTitles(""); setTrackOpen(true);
            }}>Add</Button></Box>
          {tracks.length >= 5 && <Alert severity="info" sx={{ my: 1.5 }}>Maximum of five career tracks reached.</Alert>}
          {!tracks.length && <Typography variant="body2" color="text.secondary" sx={{ p: 2, my: 2, bgcolor: "action.hover", borderRadius: 2 }}>Create your first track, such as “Web development” or “Teaching”.</Typography>}
          <Stack spacing={1.5}>{tracks.map((track) => <Box key={track.id} sx={{ p: 2, border: 1, borderColor: "divider", borderRadius: 3, display: "flex", alignItems: "center", gap: 1.5 }}>
            <Box sx={{ width: 12, height: 12, flexShrink: 0, borderRadius: "50%", bgcolor: track.color }} /><Box sx={{ flex: 1, minWidth: 0 }}><Typography fontWeight={700}>{track.name}</Typography><Typography variant="caption" color="text.secondary">{profileItems.filter((p) => p.trackIds.includes(track.id)).length} profile items · {track.approvedTitles?.length ?? 0} approved titles</Typography></Box>
            <Tooltip title="Configure track"><IconButton size="small" aria-label={`Configure ${track.name}`} onClick={(event) => {
              event.currentTarget.blur(); setEditingTrackId(track.id); setTrackName(track.name);
              setTrackLinks({ github: track.contactLinks?.github ?? "", portfolio: track.contactLinks?.portfolio ?? "", linkedin: track.contactLinks?.linkedin ?? "" });
              setTrackTitles((track.approvedTitles ?? []).join("\n")); setTrackOpen(true);
            }}><EditOutlined fontSize="small" /></IconButton></Tooltip><CheckRounded color="success" />
          </Box>)}</Stack>
          {!!sourceCvs.length && <Box sx={{ mt: 3 }}><Typography variant="subtitle2" fontWeight={750} sx={{ mb: 1 }}>Saved source CVs</Typography>
            <Stack spacing={1}>{sourceCvs.map((source) => <Box key={source.id} sx={{ p: 1.5, border: 1, borderColor: "divider", borderRadius: 2 }}>
              <Typography variant="body2" fontWeight={650} noWrap>{source.fileName}</Typography>
              <Typography variant="caption" color="text.secondary">{tracks.find((track) => track.id === source.trackId)?.name} · {new Date(source.createdAt).toLocaleDateString("sv-SE")}</Typography>
              <Stack direction="row" spacing={1} sx={{ mt: .5 }}>
                <Button size="small" onClick={() => {
                  if (!storage) return;
                  void getDownloadURL(ref(storage, source.storagePath)).then((url) => window.open(url, "_blank", "noopener,noreferrer"));
                }}>Open</Button>
                <Button size="small" color="error" onClick={() => {
                  if (!storage || !window.confirm(`Permanently delete "${source.fileName}"?`)) return;
                  void deleteObject(ref(storage, source.storagePath)).then(() => deleteSourceCv(source.id));
                }}>Delete</Button>
              </Stack>
            </Box>)}</Stack>
          </Box>}
          {!!importChanges.length && <Box sx={{ mt: 3 }}><Typography variant="subtitle2" fontWeight={750}>Import history</Typography>
            <Typography variant="caption" color="text.secondary">Undo restores the previous card or removes a newly added one.</Typography>
            <Stack spacing={1} sx={{ mt: 1 }}>{importChanges.slice(0, 8).map((change) => <Box key={change.id} sx={{ p: 1.5, border: 1, borderColor: "divider", borderRadius: 2 }}>
              <Typography variant="body2" fontWeight={650}>{change.action === "update" ? "Updated" : "Added"}: {change.after.title}</Typography>
              <Typography variant="caption" color="text.secondary">{new Date(change.createdAt).toLocaleString("sv-SE")}</Typography>
              <Button size="small" sx={{ display: "block", mt: .5 }} onClick={() => void undoImportChange(change)}>Undo</Button>
            </Box>)}</Stack>
          </Box>}
        </CardContent></Card></Grid>
        <Grid size={{ xs: 12, lg: 8 }}><Stack spacing={2}>
          <Card><CardContent sx={{ p: 2 }}><Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <TextField id="profile-kind-filter" name="profileKindFilter" select size="small" fullWidth label="Information type" value={kindFilter} onChange={(event) => setKindFilter(event.target.value)}>
              <MenuItem value="all">All information</MenuItem>
              {["contact", "summary", "experience", "education", "skill", "language", "project", "certification", "volunteering", "interest"].map((kind) => <MenuItem value={kind} key={kind}>{kind}</MenuItem>)}
            </TextField>
            <TextField id="profile-track-filter" name="profileTrackFilter" select size="small" fullWidth label="Career track" value={trackFilter} onChange={(event) => setTrackFilter(event.target.value)}>
              <MenuItem value="all">All tracks</MenuItem>{tracks.map((track) => <MenuItem value={track.id} key={track.id}>{track.name}</MenuItem>)}
            </TextField>
            <TextField id="profile-sort" name="profileSort" select size="small" fullWidth label="Sort by" value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
              <MenuItem value="type">Information type</MenuItem><MenuItem value="title">Title A-Z</MenuItem><MenuItem value="newest">Most recent</MenuItem>
            </TextField>
          </Stack></CardContent></Card>
          {!visibleItems.length && <Alert severity="info">No profile information matches these filters.</Alert>}
          {Object.entries(groupedItems).map(([kind, entries]) => <Accordion key={kind} defaultExpanded={kind === "experience" || kind === "education"}>
            <AccordionSummary expandIcon={<ExpandMoreRounded />}><Typography fontWeight={750} sx={{ textTransform: "capitalize", flex: 1 }}>{kind}</Typography><Chip size="small" label={entries.length} /></AccordionSummary>
            <AccordionDetails><Stack spacing={1.5}>{entries.map((profile) => <Card variant="outlined" key={profile.id}><CardContent sx={{ p: 2.5 }}>
            <Box sx={{ display: "flex", flexDirection: { xs: "column", sm: "row" }, justifyContent: "space-between", gap: 2 }}><Box sx={{ minWidth: 0 }}><Typography variant="overline" color="primary" fontWeight={800}>{profile.kind}</Typography>
              <Typography variant="h6" fontWeight={750}>{profile.title}</Typography><Typography variant="body2" color="text.secondary">{profile.organization}</Typography>
              {(profile.startDate || profile.endDate) && <Typography variant="body2" color="text.secondary">{profile.startDate || "Unknown"} – {profile.endDate || "Present"}</Typography>}</Box>
              <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: .5, minWidth: 0, justifyContent: { xs: "flex-start", sm: "flex-end" } }}>
                {profile.trackIds.map((id) => <Chip size="small" label={tracks.find((t) => t.id === id)?.name} key={id} />)}
                <Tooltip title="Edit"><IconButton aria-label={`Edit ${profile.title}`} onClick={(event) => {
                  event.currentTarget.blur(); setEditingId(profile.id); setItem({
                    kind: profile.kind, title: profile.title, organization: profile.organization ?? "",
                    startDate: profile.startDate ?? "", endDate: profile.endDate ?? "",
                    description: profile.description, trackIds: profile.trackIds, shared: profile.shared ?? false, trackDescriptions: profile.trackDescriptions ?? {}
                  }); setOpen(true);
                }}><EditOutlined /></IconButton></Tooltip>
                <Tooltip title="Delete"><IconButton color="error" aria-label={`Delete ${profile.title}`} onClick={() => {
                  if (window.confirm(`Delete "${profile.title}" from your master profile?`)) void deleteProfileItem(profile.id);
                }}><DeleteOutlineRounded /></IconButton></Tooltip>
              </Box></Box>
            <Typography sx={{ mt: 2 }}>{profile.description}</Typography>
          </CardContent></Card>)}</Stack></AccordionDetails></Accordion>)}
        </Stack></Grid>
      </Grid>
      <Drawer anchor="right" open={open} onClose={() => setOpen(false)} PaperProps={{ sx: { width: { xs: "100%", sm: 520 }, p: { xs: 2, sm: 3 }, overflowWrap: "anywhere" } }}>
        <Typography variant="h5" fontWeight={750} sx={{ mb: 2 }}>{editingId ? "Edit profile item" : "Add to master profile"}</Typography>
        <Stack spacing={2} sx={{ mt: 1 }}><TextField id="profile-item-type" name="profileItemType" select label="Type" value={item.kind} onChange={(e) => setItem({ ...item, kind: e.target.value })}>
          {["contact", "summary", "experience", "education", "skill", "language", "project", "certification", "volunteering", "interest"].map((k) => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField><TextField id="profile-item-title" name="profileItemTitle" label="Title" value={item.title} onChange={(e) => setItem({ ...item, title: e.target.value })} />
          <TextField id="profile-item-organization" name="profileItemOrganization" label="Organization" value={item.organization} onChange={(e) => setItem({ ...item, organization: e.target.value })} />
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <TextField id="profile-item-start" name="profileItemStart" fullWidth label="Start year or date" value={item.startDate} onChange={(e) => setItem({ ...item, startDate: e.target.value })} />
            <TextField id="profile-item-end" name="profileItemEnd" fullWidth label="End year/date or Present" value={item.endDate} onChange={(e) => setItem({ ...item, endDate: e.target.value })} />
          </Stack>
          {item.kind === "language" ? <TextField id="profile-item-description" name="profileItemDescription" select label="Language level" value={item.description} onChange={(e) => setItem({ ...item, description: e.target.value })}>
            {["Native", "Fluent", "Professional working proficiency", "Conversational", "Basic", "CEFR A1", "CEFR A2", "CEFR B1", "CEFR B2", "CEFR C1", "CEFR C2"].map((level) => <MenuItem value={level} key={level}>{level}</MenuItem>)}
          </TextField> : <TextField id="profile-item-description" name="profileItemDescription" label={item.kind === "experience" ? "Responsibilities and role coverage" : "Details"} multiline rows={5} value={item.description} onChange={(e) => setItem({ ...item, description: e.target.value })} />}
          <FormControlLabel control={<Checkbox id="profile-item-shared" name="profileItemShared" checked={item.shared} onChange={(event) => setItem({ ...item, shared: event.target.checked })} />} label="Shared across all career tracks" />
          <TextField id="profile-item-tracks" name="profileItemTracks" select SelectProps={{ multiple: true }} label="Career tracks" value={item.trackIds} onChange={(e) => setItem({ ...item, trackIds: typeof e.target.value === "string" ? e.target.value.split(",") : e.target.value })}>
            {tracks.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
          </TextField>
          {item.trackIds.map((trackId) => <TextField key={trackId} id={`profile-track-description-${trackId}`} name={`trackDescription_${trackId}`} multiline rows={3}
            label={`${tracks.find((track) => track.id === trackId)?.name ?? "Track"}-specific description (optional)`}
            value={item.trackDescriptions[trackId] ?? ""} onChange={(event) => setItem({ ...item, trackDescriptions: { ...item.trackDescriptions, [trackId]: event.target.value } })}
            helperText="When supplied, this replaces the shared description for documents generated from this track." />)}
          </Stack>
        <Stack direction="row" justifyContent="flex-end" spacing={1} sx={{ mt: 3 }}><Button onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!item.title.trim() || (!item.shared && !item.trackIds.length)} variant="contained" onClick={save}>Save</Button></Stack>
      </Drawer>
      <Dialog open={trackOpen} onClose={() => setTrackOpen(false)} fullWidth maxWidth="sm"><DialogTitle>{editingTrackId ? "Configure career track" : "New career track"}</DialogTitle><DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField id="new-track-name" name="trackName" autoFocus fullWidth label="Track name" value={trackName} onChange={(e) => setTrackName(e.target.value)} />
          <Typography variant="subtitle2">Links used for this track</Typography>
          <TextField id="track-github" name="trackGithub" label="GitHub" value={trackLinks.github} onChange={(event) => setTrackLinks({ ...trackLinks, github: event.target.value })} />
          <TextField id="track-portfolio" name="trackPortfolio" label="Portfolio" value={trackLinks.portfolio} onChange={(event) => setTrackLinks({ ...trackLinks, portfolio: event.target.value })} />
          <TextField id="track-linkedin" name="trackLinkedin" label="LinkedIn" value={trackLinks.linkedin} onChange={(event) => setTrackLinks({ ...trackLinks, linkedin: event.target.value })} />
          <TextField id="track-titles" name="trackTitles" label="Approved professional titles" multiline rows={3} value={trackTitles} onChange={(event) => setTrackTitles(event.target.value)}
            helperText="One approved title per line. Newly approved document titles will also be remembered." />
        </Stack>
      </DialogContent><DialogActions><Button onClick={() => setTrackOpen(false)}>Cancel</Button><Button disabled={!trackName.trim() || (!editingTrackId && tracks.length >= 5)} variant="contained" onClick={() => {
        const current = tracks.find((track) => track.id === editingTrackId);
        const next = {
          ...current, id: editingTrackId ?? crypto.randomUUID(), name: trackName.trim(), color: current?.color ?? "#6758d9",
          contactLinks: trackLinks, approvedTitles: trackTitles.split("\n").map((title) => title.trim()).filter(Boolean)
        };
        void (editingTrackId ? updateTrack(next) : addTrack(next)).then(() => { setTrackName(""); setTrackOpen(false); });
      }}>{editingTrackId ? "Save track" : "Create"}</Button></DialogActions></Dialog>
      <Dialog open={importOpen} onClose={() => !importing && setImportOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>Import a CV or LinkedIn export</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="info">Choose the career track this material belongs to. You can change individual track assignments after importing.</Alert>
            <TextField id="import-track" name="importTrackId" select required label="Career track" value={importTrackId} onChange={(e) => setImportTrackId(e.target.value)}>
              {tracks.map((track) => <MenuItem value={track.id} key={track.id}>{track.name}</MenuItem>)}
            </TextField>
            <input id="cv-import-file" name="cvImportFile" aria-label="Choose CV file" autoComplete="off" hidden type="file" accept=".pdf,.txt,application/pdf,text/plain" onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setSourceFile(file);
                setImportError(""); setImportedItems([]); setImporting(true);
                setImportProgress(10); setImportStatus("Opening the selected file…");
                void extractTextFromFile(file).then((text) => {
                  setImportProgress(35); setImportStatus("Text extracted. Review it before analysis.");
                  setImportText(text);
                }).catch((reason) => setImportError(friendlyError(reason, "Could not read this file. Check that it is a valid PDF or text file.")))
                  .finally(() => setImporting(false));
              }} />
            <Button component="label" htmlFor="cv-import-file" variant="outlined" startIcon={<CloudUploadOutlined />}>
              Choose PDF or text file
            </Button>
            <TextField id="import-cv-text" name="importCvText" label="Extracted or pasted CV text" multiline minRows={8} value={importText} onChange={(e) => setImportText(e.target.value)}
              helperText={`${importText.length.toLocaleString()} characters · Review the text before asking AI to structure it.`} />
            {(importing || importProgress === 100) && <Box ref={importProgressRef} aria-live="polite">
              <Box sx={{ display: "flex", justifyContent: "space-between", mb: .75 }}>
                <Typography variant="body2" fontWeight={650}>{importStatus}</Typography>
                <Typography variant="body2" color="text.secondary">{importProgress}%</Typography>
              </Box>
              <LinearProgress variant="determinate" value={importProgress} sx={{ height: 8, borderRadius: 4 }} />
              <Typography variant="caption" color="text.secondary">Estimated progress; processing time depends on document length and AI response time.</Typography>
            </Box>}
            {importError && <Alert severity="error">{importError}</Alert>}
            {!!importedItems.length && <Box>
              <Typography fontWeight={750} sx={{ mb: 1 }}>Ready to import ({importedItems.length})</Typography>
              <Stack spacing={1}>{importedItems.map((entry) => <Box key={entry.id} sx={{ p: 1.5, border: 1, borderColor: "divider", borderRadius: 2 }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}><Typography variant="overline" color="primary">{entry.kind}</Typography>
                  <Chip size="small" color={entry.action === "conflict" ? "warning" : entry.action === "update" ? "info" : entry.action === "add" ? "success" : "default"} label={entry.action ?? "add"} />
                </Box>
                <Typography fontWeight={700}>{entry.title}</Typography>
                {entry.organization && <Typography variant="body2" color="text.secondary">{entry.organization}</Typography>}
                {entry.reason && <Typography variant="caption" color="text.secondary">{entry.reason}</Typography>}
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
                  <Button size="small" variant="contained" onClick={() => {
                    setImportError("");
                    void acceptImportedItem(entry).catch((reason) => setImportError(friendlyError(reason, "This profile item could not be saved. Please try again.")));
                  }}>{entry.action === "duplicate" ? "Keep existing" : entry.existingId ? "Use imported version" : "Add"}</Button>
                  <Button size="small" onClick={() => setImportedItems((items) => items.filter((candidate) => candidate.id !== entry.id))}>Discard</Button>
                </Stack>
              </Box>)}</Stack>
            </Box>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button disabled={importing} onClick={() => setImportOpen(false)}>Cancel</Button>
          {!importedItems.length ? <Button variant="contained" disabled={importing || !importTrackId || importText.trim().length < 20}
            onClick={() => {
              const track = tracks.find((candidate) => candidate.id === importTrackId);
              if (!track) return;
              importScrollDone.current = false;
              setImporting(true); setImportError(""); setImportProgress(45); setImportStatus("Sending the extracted text securely for analysis…");
              const progressTimer = window.setInterval(() => setImportProgress((current) => {
                const next = Math.min(current + 3, 91);
                if (next >= 85) setImportStatus("Validating the structured profile entries…");
                else if (next >= 68) setImportStatus("Organising skills, education, and certifications…");
                else if (next >= 55) setImportStatus("Identifying roles, dates, and achievements…");
                return next;
              }), 900);
              void retainSourceCv().then(() => callAi<{ data: { items: Array<Omit<ImportedItem, "id" | "trackIds">> } }>("importProfile", {
                text: importText, trackId: track.id, trackName: track.name,
                existingItems: profileItems.map(({ trackIds: _trackIds, ...profile }) => { void _trackIds; return profile; })
              }))
                .then((result) => {
                  setImportedItems(result.data.items.map((entry) => ({ ...entry, id: crypto.randomUUID(), trackIds: [track.id] })));
                  setImportProgress(100); setImportStatus("Analysis complete. Review the entries below.");
                })
                .catch((reason) => setImportError(friendlyError(reason, "The CV could not be analysed. Please try again.")))
                .finally(() => { window.clearInterval(progressTimer); setImporting(false); });
            }}>{importing ? "Analysing CV…" : "Analyse CV"}</Button> :
            <Button variant="contained" disabled={importing} onClick={() => {
              setImporting(true); setImportProgress(25); setImportStatus("Saving approved entries to your master profile…");
              void Promise.all(importedItems.filter((entry) => entry.action !== "duplicate" && entry.action !== "conflict").map(acceptImportedItem)).then(() => {
                setImportProgress(100); setImportStatus("Profile import saved.");
                setImportOpen(false); setImportedItems([]); setImportText(""); setImportTrackId(""); setSourceFile(null);
              }).catch((reason) => setImportError(friendlyError(reason, "The selected profile information could not be saved. Please try again."))).finally(() => setImporting(false));
            }}>Accept clear additions and updates</Button>}
        </DialogActions>
      </Dialog>
    </>
  );
}
