import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { collection, deleteDoc, doc, getDoc, onSnapshot, runTransaction, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { useAuth } from "../auth/AuthContext";
import { db } from "../lib/firebase";
import { changeWorkspaceArchive, isArchived, type ArchiveCounts, type ArchiveMode } from "../lib/workspaceArchive";
import { isUnusedInitialDocument } from "../lib/documents";
import { canPrepareSuggestion, deduplicateSuggestions, MAX_PREPARED_SUGGESTIONS, suggestionRecord, type JobSuggestion } from "../lib/jobSuggestions";
import type { Application, DocumentDraft, ImportChange, PersonalDetails, ProfileItem, Reminder, SourceCv, Track } from "../types";

const EMPTY_DRAFT: DocumentDraft = {
  id: "",
  applicationId: "",
  type: "cv",
  language: "English",
  title: "",
  version: 1,
  createdAt: "",
  sections: []
};
const EMPTY_PERSONAL: PersonalDetails = { fullName: "", city: "", country: "", phone: "", email: "", linkedin: "", github: "", portfolio: "" };

type Store = {
  loading: boolean;
  applications: Application[];
  profileItems: ProfileItem[];
  reminders: Reminder[];
  tracks: Track[];
  documents: DocumentDraft[];
  personalDetails: PersonalDetails;
  sourceCvs: SourceCv[];
  importChanges: ImportChange[];
  currentDraft: DocumentDraft;
  archivedWorkspace: { applications: Application[]; documents: DocumentDraft[]; reminders: Reminder[] };
  changeArchive: (mode: ArchiveMode, expected: ArchiveCounts) => Promise<number>;
  addApplication: (application: Application) => Promise<void>;
  addJobSuggestions: (jobs: JobSuggestion[], trackId: string, prepare?: boolean) => Promise<number>;
  addApplicationWithDrafts: (application: Application, pair: DocumentDraft[]) => Promise<void>;
  commitPreparedDrafts: (id: string, drafts: DocumentDraft[], updates: Partial<Application>) => Promise<void>;
  updateApplication: (id: string, updates: Partial<Application>) => Promise<void>;
  addProfileItem: (item: ProfileItem) => Promise<void>;
  updateProfileItem: (item: ProfileItem) => Promise<void>;
  deleteProfileItem: (id: string) => Promise<void>;
  addTrack: (track: Track) => Promise<void>;
  updateTrack: (track: Track) => Promise<void>;
  savePersonalDetails: (details: PersonalDetails) => Promise<void>;
  addSourceCv: (source: SourceCv) => Promise<void>;
  deleteSourceCv: (id: string) => Promise<void>;
  recordImportChange: (change: ImportChange) => Promise<void>;
  undoImportChange: (change: ImportChange) => Promise<void>;
  toggleReminder: (id: string) => Promise<void>;
  updateDraft: (draft: DocumentDraft) => Promise<void>;
  deleteDocument: (id: string) => Promise<void>;
};

const StoreContext = createContext<Store | null>(null);

export function AppStoreProvider({ children }: PropsWithChildren) {
  const { user, configured } = useAuth();
  const [applications, setApplications] = useState<Application[]>([]);
  const [profileItems, setProfileItems] = useState<ProfileItem[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [drafts, setDrafts] = useState<DocumentDraft[]>([]);
  const [personalDetails, setPersonalDetails] = useState<PersonalDetails>(EMPTY_PERSONAL);
  const [sourceCvs, setSourceCvs] = useState<SourceCv[]>([]);
  const [importChanges, setImportChanges] = useState<ImportChange[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setApplications([]); setProfileItems([]); setReminders([]); setTracks([]); setDrafts([]); setPersonalDetails(EMPTY_PERSONAL); setSourceCvs([]); setImportChanges([]);
    if (!configured || !db || !user) return;
    setLoading(true);
    const root = doc(db, "users", user.uid);
    const publicAccountFields = { email: user.email ?? "", displayName: user.displayName ?? "", lastSeenAt: new Date().toISOString() };
    void getDoc(root).then((snapshot) =>
      snapshot.exists()
        ? setDoc(
            root,
            snapshot.data().aiEnabled === undefined ? { ...publicAccountFields, aiEnabled: false } : publicAccountFields,
            { merge: true }
          )
        : setDoc(root, { ...publicAccountFields, aiEnabled: false })
    );
    const subscriptions = [
      onSnapshot(collection(root, "applications"), (snapshot) => { setApplications(snapshot.docs.map((item) => item.data() as Application)); setLoading(false); }),
      onSnapshot(collection(root, "profileItems"), (snapshot) => setProfileItems(snapshot.docs.map((item) => item.data() as ProfileItem))),
      onSnapshot(collection(root, "reminders"), (snapshot) => setReminders(snapshot.docs.map((item) => item.data() as Reminder))),
      onSnapshot(collection(root, "tracks"), (snapshot) => setTracks(snapshot.docs.map((item) => item.data() as Track))),
      onSnapshot(doc(root, "settings", "personal"), (snapshot) => setPersonalDetails(snapshot.exists() ? { ...EMPTY_PERSONAL, ...snapshot.data() } as PersonalDetails : EMPTY_PERSONAL)),
      onSnapshot(collection(root, "sourceCvs"), (snapshot) => setSourceCvs(snapshot.docs.map((item) => item.data() as SourceCv).sort((a, b) => b.createdAt.localeCompare(a.createdAt)))),
      onSnapshot(collection(root, "importChanges"), (snapshot) => setImportChanges(snapshot.docs.map((item) => item.data() as ImportChange).sort((a, b) => b.createdAt.localeCompare(a.createdAt)))),
      onSnapshot(collection(root, "documents"), (snapshot) => setDrafts(
        snapshot.docs.map((item) => item.data() as DocumentDraft).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      ))
    ];
    return () => subscriptions.forEach((unsubscribe) => unsubscribe());
  }, [configured, user]);

  const ownedCollection = useCallback((name: string) => {
    if (!db || !user) throw new Error("You must be signed in to change data.");
    return collection(doc(db, "users", user.uid), name);
  }, [user]);
  const value = useMemo<Store>(() => ({
    loading,
    applications: applications.filter((item) => !isArchived(item)),
    profileItems,
    reminders: reminders.filter((item) => !isArchived(item)),
    tracks,
    documents: drafts.filter((item) => !isArchived(item)),
    personalDetails,
    sourceCvs,
    importChanges,
    currentDraft: drafts.find((item) => !isArchived(item)) ?? EMPTY_DRAFT,
    archivedWorkspace: {
      applications: applications.filter(isArchived),
      documents: drafts.filter(isArchived),
      reminders: reminders.filter(isArchived)
    },
    changeArchive: async (mode, expected) => {
      if (!db || !user) throw new Error("Sign in to archive or restore your workspace.");
      return changeWorkspaceArchive(db, user.uid, mode, expected);
    },
    addApplication: async (application) => { await setDoc(doc(ownedCollection("applications"), application.id), application); },
    addJobSuggestions: async (jobs, trackId, prepare = false) => {
      if (!db || !user || loading || !tracks.some((track) => track.id === trackId)) {
        throw new Error("Wait for your tracker to load and choose a career track.");
      }
      const collectionRef = ownedCollection("applications");
      const time = new Date().toISOString();
      const unique = deduplicateSuggestions(jobs, applications);
      if (prepare && unique.filter(canPrepareSuggestion).length > MAX_PREPARED_SUGGESTIONS) {
        throw new Error("Prepare at most three suggestions at a time.");
      }
      const records = await Promise.all(unique.map((job) => suggestionRecord(job, trackId, time, prepare)));
      if (!records.length) return 0;
      const refs = records.map((application) => doc(collectionRef, application.id));
      return runTransaction(db, async (transaction) => {
        const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
        let saved = 0;
        snapshots.forEach((snapshot, index) => {
          if (!snapshot.exists()) {
            transaction.set(refs[index], records[index]);
            saved += 1;
          }
        });
        return saved;
      });
    },
    addApplicationWithDrafts: async (application, pair) => {
      if (!db) throw new Error("You must be signed in to change data.");
      const batch = writeBatch(db);
      batch.set(doc(ownedCollection("applications"), application.id), application);
      for (const draft of pair) {
        const saved = Object.fromEntries(Object.entries(draft).filter(([, value]) => value !== undefined));
        batch.set(doc(ownedCollection("documents"), draft.id), saved);
      }
      await batch.commit();
    },
    commitPreparedDrafts: async (id, pair, updates) => {
      if (!db) throw new Error("You must be signed in to change data.");
      const applicationRef = doc(ownedCollection("applications"), id);
      const refs = pair.map((draft) => doc(ownedCollection("documents"), draft.id));
      await runTransaction(db, async (transaction) => {
        const application = await transaction.get(applicationRef);
        if (!application.exists() || isArchived(application.data()) || application.data().status !== "Generating documents") return;
        const existing = await Promise.all(refs.map((ref) => transaction.get(ref)));
        pair.forEach((draft, index) => {
          if (!existing[index].exists()) {
            transaction.set(refs[index], Object.fromEntries(Object.entries(draft).filter(([, value]) => value !== undefined)));
          }
        });
        transaction.update(applicationRef, updates);
      });
    },
    updateApplication: async (id, updates) => {
      const submittedDocumentIds = updates.submittedDocumentIds;
      if (db && updates.status === "Applied" && submittedDocumentIds) {
        const batch = writeBatch(db);
        batch.update(doc(ownedCollection("applications"), id), updates);
        drafts
          .filter((draft) => isUnusedInitialDocument(draft, id, submittedDocumentIds))
          .forEach((draft) => batch.delete(doc(ownedCollection("documents"), draft.id)));
        await batch.commit();
        return;
      }
      await updateDoc(doc(ownedCollection("applications"), id), updates);
    },
    addProfileItem: async (item) => { await setDoc(doc(ownedCollection("profileItems"), item.id), item); },
    updateProfileItem: async (item) => { await setDoc(doc(ownedCollection("profileItems"), item.id), item); },
    deleteProfileItem: async (id) => { await deleteDoc(doc(ownedCollection("profileItems"), id)); },
    addTrack: async (track) => { await setDoc(doc(ownedCollection("tracks"), track.id), track); },
    updateTrack: async (track) => { await setDoc(doc(ownedCollection("tracks"), track.id), track); },
    savePersonalDetails: async (details) => { await setDoc(doc(ownedCollection("settings"), "personal"), details); },
    addSourceCv: async (source) => { await setDoc(doc(ownedCollection("sourceCvs"), source.id), source); },
    deleteSourceCv: async (id) => { await deleteDoc(doc(ownedCollection("sourceCvs"), id)); },
    recordImportChange: async (change) => {
      const savedChange = change.before ? change : {
        id: change.id, trackId: change.trackId, itemId: change.itemId,
        action: change.action, after: change.after, createdAt: change.createdAt
      };
      await setDoc(doc(ownedCollection("importChanges"), change.id), savedChange);
    },
    undoImportChange: async (change) => {
      const itemRef = doc(ownedCollection("profileItems"), change.itemId);
      if (change.before) await setDoc(itemRef, change.before);
      else await deleteDoc(itemRef);
      await deleteDoc(doc(ownedCollection("importChanges"), change.id));
    },
    toggleReminder: async (id) => {
      const reminder = reminders.find((item) => item.id === id);
      if (reminder) await updateDoc(doc(ownedCollection("reminders"), id), { done: !reminder.done });
    },
    updateDraft: async (draft) => {
      const saved = { ...draft, id: draft.id || crypto.randomUUID(), createdAt: draft.createdAt || new Date().toISOString() };
      setDrafts((items) => [saved, ...items.filter((item) => item.id !== saved.id)]);
      await setDoc(doc(ownedCollection("documents"), saved.id), saved);
    },
    deleteDocument: async (id) => { await deleteDoc(doc(ownedCollection("documents"), id)); }
  }), [loading, applications, profileItems, reminders, tracks, drafts, personalDetails, sourceCvs, importChanges, ownedCollection, user]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useAppStore() {
  const value = useContext(StoreContext);
  if (!value) throw new Error("useAppStore must be used inside AppStoreProvider");
  return value;
}
