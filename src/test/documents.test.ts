import { describe, expect, it } from "vitest";
import { isUnusedInitialDocument } from "../lib/documents";
import type { DocumentDraft } from "../types";

const document = (updates: Partial<DocumentDraft> = {}): DocumentDraft => ({
  id: "initial-document",
  applicationId: "application-1",
  type: "cv",
  language: "English",
  title: "CV",
  lifecycle: "initial",
  sections: [],
  version: 1,
  createdAt: "2026-07-29T00:00:00.000Z",
  ...updates
});

describe("isUnusedInitialDocument", () => {
  it("removes an unselected initial document for the applied application", () => {
    expect(isUnusedInitialDocument(document(), "application-1", ["final-document"])).toBe(true);
  });

  it("preserves a selected initial document", () => {
    expect(isUnusedInitialDocument(document(), "application-1", ["initial-document"])).toBe(false);
  });

  it("preserves final documents and documents belonging to another application", () => {
    expect(isUnusedInitialDocument(document({ lifecycle: "final" }), "application-1", [])).toBe(false);
    expect(isUnusedInitialDocument(document(), "application-2", [])).toBe(false);
  });

  it("treats legacy documents without a lifecycle as initial", () => {
    expect(isUnusedInitialDocument(document({ lifecycle: undefined }), "application-1", [])).toBe(true);
  });
});
