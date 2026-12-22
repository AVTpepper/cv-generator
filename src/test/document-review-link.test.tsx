import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Documents } from "../pages/Documents";
import type { Application, DocumentDraft } from "../types";

const store = vi.hoisted(() => ({ value: {} }));
vi.mock("../store/AppStore", () => ({ useAppStore: () => store.value }));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("../lib/ai", () => ({ callAi: vi.fn() }));
vi.mock("../components/CvPdf", () => ({ CvPdf: ({ draft }: { draft: DocumentDraft }) => <span>{draft.title} PDF</span> }));
vi.mock("@react-pdf/renderer", () => ({
  PDFViewer: ({ children }: { children: React.ReactNode }) => <aside>{children}</aside>,
  PDFDownloadLink: ({ children }: { children: (props: { loading: boolean }) => React.ReactNode }) => <>{children({ loading: false })}</>
}));

const app = (id: string, company: string, status: Application["status"] = "Documents generated"): Application => ({
  id, company, role: "Engineer", status, trackId: "t", location: "", description: "An illustrative listing", createdAt: "2099-01-01"
});
const first = app("first", "First Studio");
const second = app("second", "Second Studio");
const ineligible = app("applied", "Elsewhere", "Applied");
const draft = (applicationId: string): DocumentDraft => ({
  id: applicationId + "-cv", applicationId, type: "cv", language: "English", title: applicationId + " title",
  sections: [{ id: "summary", title: "Summary", content: applicationId + " profile text" }],
  version: 1, createdAt: "2099-01-01"
});
function setStore(applications = [first, second, ineligible], loading = false) {
  store.value = { applications, loading, documents: [draft("first"), draft("second")], currentDraft: draft("first"),
    tracks: [], profileItems: [], personalDetails: {}, updateDraft: vi.fn(), updateTrack: vi.fn(), deleteDocument: vi.fn() };
}
function view(path: string) {
  return <MemoryRouter initialEntries={[path]}>
    <Link to="/documents?applicationId=first">First link</Link>
    <Link to="/documents?applicationId=second">Second link</Link>
    <Link to="/documents?applicationId=archived">Archived link</Link>
    <Documents />
  </MemoryRouter>;
}
afterEach(cleanup);

describe("exact document review links", () => {
  it.each(["archived", "applied"])("never opens another employer when %s is unavailable in Studio", (id) => {
    setStore();
    render(view("/documents?applicationId=" + id));
    expect(screen.getByText(/This application is no longer available/)).toBeVisible();
    expect(screen.queryByDisplayValue("first profile text")).not.toBeInTheDocument();
    expect(screen.queryByText("first title PDF")).not.toBeInTheDocument();
  });

  it("switches between same-screen links and never offers the old PDF during preview debounce", async () => {
    setStore();
    render(view("/documents?applicationId=first"));
    expect(await screen.findByDisplayValue("first profile text")).toBeVisible();
    fireEvent.click(screen.getByText("Second link"));
    expect(await screen.findByDisplayValue("second profile text")).toBeVisible();
    expect(screen.queryByText("first title PDF")).not.toBeInTheDocument();
    expect(screen.getByText("second title PDF")).toBeVisible();
    fireEvent.click(screen.getByText("Archived link"));
    expect(screen.getByText(/no longer available/)).toBeVisible();
    expect(screen.queryByText("second title PDF")).not.toBeInTheDocument();
  });

  it("keeps default browsing and explicit selector navigation", async () => {
    setStore();
    render(view("/documents"));
    expect(await screen.findByDisplayValue("first profile text")).toBeVisible();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Application" }));
    fireEvent.click(screen.getByRole("option", { name: "Engineer · Second Studio" }));
    expect(await screen.findByDisplayValue("second profile text")).toBeVisible();
  });

  it("waits for the exact new quick-draft record and selects it on arrival", async () => {
    setStore([first], true);
    const path = "/documents?applicationId=second&from=quick-draft&language=Danish";
    const { rerender } = render(view(path));
    expect(screen.getByText(/Waiting for this application/)).toBeVisible();
    expect(screen.queryByText("first title PDF")).not.toBeInTheDocument();
    setStore([first, second]);
    rerender(view(path));
    expect(await screen.findByDisplayValue("second profile text")).toBeVisible();
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Language" })).toHaveTextContent("Danish"));
  });

  it("preserves unsaved edits behind an explicit choice when a different review link opens", async () => {
    setStore();
    render(view("/documents?applicationId=first"));
    fireEvent.change(await screen.findByDisplayValue("first profile text"), { target: { value: "Fictional unsaved edit" } });
    fireEvent.click(screen.getByText("Second link"));
    expect(screen.getByText(/You have unsaved edits/)).toBeVisible();
    expect(screen.queryByText("first title PDF")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Return to unsaved draft" }));
    expect(await screen.findByDisplayValue("Fictional unsaved edit")).toBeVisible();
  });
});
