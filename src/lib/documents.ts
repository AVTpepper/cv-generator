import type { DocumentDraft } from "../types";

export function isUnusedInitialDocument(
  document: DocumentDraft,
  applicationId: string,
  submittedDocumentIds: readonly string[]
) {
  return document.applicationId === applicationId
    && (document.lifecycle ?? "initial") === "initial"
    && !submittedDocumentIds.includes(document.id);
}
