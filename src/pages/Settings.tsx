import { useEffect, useState } from "react";
import { DeleteForeverRounded, DownloadRounded, SecurityRounded } from "@mui/icons-material";
import { Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid, MenuItem, Stack, Switch, Typography } from "@mui/material";
import { TextField } from "../components/AccessibleTextField";
import { WorkspaceArchive } from "../components/WorkspaceArchive";
import { PageHeader } from "../components/PageHeader";
import { useThemeSettings } from "../theme/ThemeContext";
import { useAppStore } from "../store/AppStore";
import { useAuth } from "../auth/AuthContext";
import { db } from "../lib/firebase";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { callAi } from "../lib/ai";

export function Settings() {
  const { mode, setMode, paletteName, setPaletteName } = useThemeSettings();
  const store = useAppStore();
  const { user, logout } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [preferences, setPreferences] = useState("");
  const [preferenceSaved, setPreferenceSaved] = useState(false);
  useEffect(() => {
    if (!db || !user) return;
    void getDoc(doc(db, "users", user.uid, "settings", "writing")).then((snapshot) => {
      const data = snapshot.data();
      const values = Array.isArray(data?.preferences) ? data.preferences : [];
      setPreferences(values.join("\n"));
    });
  }, [user]);
  const exportData = () => {
    const payload = JSON.stringify({ applications: store.applications, profile: store.profileItems, tracks: store.tracks, reminders: store.reminders, document: store.currentDraft, documents: store.documents, archivedWorkspace: store.archivedWorkspace, writingPreferences: preferences.split("\n").filter(Boolean) }, null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "career-canvas-export.json"; anchor.click(); URL.revokeObjectURL(url);
  };
  return (
    <>
      <PageHeader eyebrow="Workspace" title="Settings" subtitle="Appearance, AI preferences, privacy, and complete control over your data." />
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 6 }} sx={{ minWidth: 0 }}><Stack spacing={2.5}>
          <Card><CardContent sx={{ p: 3 }}><Typography variant="h6" fontWeight={750}>Appearance</Typography>
            <FormControlLabel sx={{ my: 1.5 }} control={<Switch id="dark-mode" name="darkMode" checked={mode === "dark"} onChange={(e) => setMode(e.target.checked ? "dark" : "light")} />} label="Dark mode" />
            <TextField id="appearance-palette" name="appearancePalette" select fullWidth label="Website colour palette" value={paletteName} onChange={(e) => setPaletteName(e.target.value as typeof paletteName)}>
              <MenuItem value="violet">Playful violet</MenuItem><MenuItem value="forest">Nordic forest</MenuItem><MenuItem value="ocean">Clear ocean</MenuItem>
            </TextField></CardContent></Card>
          <Card><CardContent sx={{ p: 3 }}><Typography variant="h6" fontWeight={750}>AI writing memory</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ my: 1.5 }}>After you save an edited AI draft, the app records concise preferences and approved examples—not a copy of every keystroke. You can inspect or clear them.</Typography>
            <TextField id="writing-preferences" name="writingPreferences" fullWidth multiline rows={4} label="Writing preferences" value={preferences} onChange={(event) => { setPreferences(event.target.value); setPreferenceSaved(false); }}
              helperText={preferences ? "One preference per line. These instructions are used in future AI generations." : "No writing preferences have been saved yet."} />
            <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
              <Button disabled={!user} onClick={() => {
                if (!db || !user) return;
                const values = preferences.split("\n").map((value) => value.trim()).filter(Boolean);
                void setDoc(doc(db, "users", user.uid, "settings", "writing"), { preferences: values }, { merge: true }).then(() => setPreferenceSaved(true));
              }}>Save preferences</Button>
              <Button color="error" disabled={!preferences} onClick={() => {
                if (!db || !user) return;
                void deleteDoc(doc(db, "users", user.uid, "settings", "writing")).then(() => { setPreferences(""); setPreferenceSaved(false); });
              }}>Clear</Button>
            </Stack>
            {preferenceSaved && <Alert severity="success" sx={{ mt: 1 }}>Writing preferences saved.</Alert>}</CardContent></Card>
        </Stack></Grid>
        <Grid size={{ xs: 12, md: 6 }} sx={{ minWidth: 0 }}><Stack spacing={2.5}>
          <Card><CardContent sx={{ p: 3 }}><Box sx={{ display: "flex", gap: 1, alignItems: "center" }}><SecurityRounded color="primary" /><Typography variant="h6" fontWeight={750}>AI and privacy</Typography></Box>
            <Typography variant="body2" color="text.secondary" sx={{ my: 1.5 }}>Your OpenAI key lives only in Firebase Secret Manager. CV and job information is sent to OpenAI only when you request extraction or generation.</Typography>
            <Alert severity="success">API key is never shipped to the browser.</Alert>
          </CardContent></Card>
          <WorkspaceArchive
            enabled={!!user && !store.loading}
            active={{ applications: store.applications.length, documents: store.documents.length, reminders: store.reminders.length }}
            archived={{
              applications: store.archivedWorkspace.applications.length,
              documents: store.archivedWorkspace.documents.length,
              reminders: store.archivedWorkspace.reminders.length
            }}
            archivedJobs={store.archivedWorkspace.applications}
            changeArchive={store.changeArchive}
          />
          <Card><CardContent sx={{ p: 3 }}><Typography variant="h6" fontWeight={750}>Your data</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ my: 1.5 }}>Download a portable JSON copy or permanently remove your account and all associated files.</Typography>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1}><Button variant="outlined" startIcon={<DownloadRounded />} onClick={exportData}>Export all data</Button>
              <Button color="error" startIcon={<DeleteForeverRounded />} onClick={(event) => { event.currentTarget.blur(); setConfirmDelete(true); }}>Delete account</Button></Stack>
          </CardContent></Card>
        </Stack></Grid>
      </Grid>
      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)}><DialogTitle>Permanently delete account?</DialogTitle><DialogContent>
        <Typography>This removes your profile, applications, documents, reminders, writing preferences, uploaded files, and authentication account. It cannot be undone.</Typography>
        <TextField id="delete-confirmation" name="deleteConfirmation" sx={{ mt: 2 }} fullWidth label='Type "DELETE" to confirm' value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} />
      </DialogContent><DialogActions><Button onClick={() => setConfirmDelete(false)}>Cancel</Button><Button disabled={deleteConfirmation !== "DELETE"} color="error" variant="contained"
        onClick={() => void callAi<{ deleted: boolean }>("deleteAccount", {}).then(() => logout()).then(() => window.location.assign("/login"))}>Delete everything</Button></DialogActions></Dialog>
    </>
  );
}
