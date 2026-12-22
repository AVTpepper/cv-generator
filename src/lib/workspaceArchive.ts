import { collection, deleteField, getDocsFromServer, limit, query, writeBatch, type Firestore } from "firebase/firestore";

export const MAX_ARCHIVE_ITEMS = 400;
const collections = ["applications", "documents", "reminders"] as const;
export type ArchiveCounts = Record<typeof collections[number], number>;
export type ArchiveMode = "archive" | "restore";
export const archiveTotal = (counts: ArchiveCounts) => collections.reduce((sum, name) => sum + counts[name], 0);
export const isArchived = (item: { archivedAt?: unknown }) => typeof item.archivedAt === "string" && item.archivedAt.length > 0;

export async function changeWorkspaceArchive(db: Firestore, uid: string, mode: ArchiveMode, expected: ArchiveCounts) {
  // Read only records under the authenticated caller's UID; owner rules enforce the boundary.
  // Read from the server so a stale cache can't turn a confirmed action into a different one.
  const scans = await Promise.all(collections.map((name) =>
    getDocsFromServer(query(collection(db, "users", uid, name), limit(MAX_ARCHIVE_ITEMS + 1)))
  ));
  if (scans.some((scan) => scan.docs.length > MAX_ARCHIVE_ITEMS)) {
    throw new Error("This workspace is too large for a single safe archive change. No records were changed.");
  }
  const changedAt = new Date().toISOString();
  const updates = scans.flatMap((scan, i) => {
    const targets = scan.docs.filter((snapshot) => isArchived(snapshot.data()) === (mode === "restore"));
    if (targets.length !== expected[collections[i]]) {
      throw new Error("Your workspace changed after you opened the confirmation. Close it and check the new counts before retrying.");
    }
    return targets.map((snapshot) => ({ snapshot, isApplication: i === 0 }));
  });
  if (updates.length > MAX_ARCHIVE_ITEMS) {
    throw new Error("This workspace is too large for a single safe archive change. No records were changed.");
  }
  if (!updates.length) return 0;
  // Atomic across all three collections. No documents are deleted or copied.
  const batch = writeBatch(db);
  for (const { snapshot, isApplication } of updates) {
    const data = snapshot.data();
    const planned = mode === "restore" && isApplication && data.status === "Generating documents";
    batch.update(snapshot.ref, {
      archivedAt: mode === "archive" ? changedAt : deleteField(),
      ...(planned ? {
        status: "Job added", statusChangedAt: changedAt, documentGenerationError: "",
        statusHistory: [...(Array.isArray(data.statusHistory) ? data.statusHistory : []), { status: "Job added", changedAt }]
      } : {})
    });
  }
  await batch.commit();
  return updates.length;
}
