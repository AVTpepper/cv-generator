import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Firestore } from "firebase/firestore";
import { WorkspaceArchive } from "../components/WorkspaceArchive";
import { changeWorkspaceArchive } from "../lib/workspaceArchive";

const firebase = vi.hoisted(() => ({
  collection: vi.fn((_db, ...path) => path.join("/")),
  getDocsFromServer: vi.fn(), limit: vi.fn(), query: vi.fn((path) => path),
  deleteField: vi.fn(() => "delete-field-sentinel"), writeBatch: vi.fn(),
  update: vi.fn(), commit: vi.fn()
}));
vi.mock("firebase/firestore", () => firebase);
const active = { applications: 2, documents: 3, reminders: 1 };
const archived = { applications: 1, documents: 2, reminders: 0 };
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const record = (ref: string, values: object = {}) => ({ ref, data: () => values });

describe("reversible workspace archive", () => {
  it("uses only the owner's three collections and marks records without deleting data", async () => {
    firebase.writeBatch.mockReturnValue(firebase);
    firebase.getDocsFromServer.mockResolvedValueOnce({ docs: [record("app", { company: "Example" })] })
      .mockResolvedValueOnce({ docs: [record("doc"), record("archived", { archivedAt: "previous" })] })
      .mockResolvedValueOnce({ docs: [] });
    expect(await changeWorkspaceArchive({} as Firestore, "ownerA", "archive", { applications: 1, documents: 1, reminders: 0 })).toBe(2);
    expect(firebase.getDocsFromServer.mock.calls.map(([path]) => path)).toEqual([
      "users/ownerA/applications", "users/ownerA/documents", "users/ownerA/reminders"
    ]);
    expect(firebase.update.mock.calls).toEqual([
      ["app", { archivedAt: expect.any(String) }], ["doc", { archivedAt: expect.any(String) }]
    ]);
    expect(firebase.commit).toHaveBeenCalledTimes(1);
  });

  it("refuses a stale confirmation without changing any record", async () => {
    firebase.getDocsFromServer.mockResolvedValueOnce({ docs: [record("app"), record("new")] })
      .mockResolvedValueOnce({ docs: [] }).mockResolvedValueOnce({ docs: [] });
    await expect(changeWorkspaceArchive({} as Firestore, "ownerA", "archive", { applications: 1, documents: 0, reminders: 0 }))
      .rejects.toThrow("workspace changed");
    expect(firebase.writeBatch).not.toHaveBeenCalled();
  });

  it("restores queued jobs as Job added, without restarting paid generation", async () => {
    firebase.writeBatch.mockReturnValue(firebase);
    firebase.getDocsFromServer.mockResolvedValueOnce({ docs: [record("app", { archivedAt: "past", status: "Generating documents" })] })
      .mockResolvedValueOnce({ docs: [] }).mockResolvedValueOnce({ docs: [] });
    expect(await changeWorkspaceArchive({} as Firestore, "ownerA", "restore", { applications: 1, documents: 0, reminders: 0 })).toBe(1);
    expect(firebase.update).toHaveBeenCalledWith("app", expect.objectContaining({ archivedAt: "delete-field-sentinel", status: "Job added" }));
  });

  it("requires a second action and allows cancelling with the keyboard", async () => {
    const changeArchive = vi.fn().mockResolvedValue(6);
    render(<WorkspaceArchive enabled active={active} archived={archived} archivedJobs={[]} changeArchive={changeArchive} />);
    fireEvent.click(screen.getByRole("button", { name: "Archive current workspace" }));
    const dialog = screen.getByRole("dialog", { name: "Archive your workspace?" });
    expect(dialog).toHaveTextContent("2 applications, 3 documents, and 1 reminder");
    expect(changeArchive).not.toHaveBeenCalled();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(dialog).not.toBeVisible());
    expect(changeArchive).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Archive current workspace" }));
    fireEvent.click(screen.getByRole("button", { name: "Archive records" }));
    expect(await screen.findByText("6 records archived.")).toBeVisible();
    expect(changeArchive).toHaveBeenCalledWith("archive", active);
  });

  it("shows a clear verification error after a rejected write", async () => {
    const changeArchive = vi.fn().mockRejectedValue(new Error("network"));
    render(<WorkspaceArchive enabled active={active} archived={archived} archivedJobs={[]} changeArchive={changeArchive} />);
    fireEvent.click(screen.getByRole("button", { name: "Restore all archived records" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore records" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not verify the archive change");
    expect(changeArchive).toHaveBeenCalledWith("restore", archived);
  });
});
