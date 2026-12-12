import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NewApplication } from "../pages/NewApplication";
import { callAi } from "../lib/ai";
import type { Application, DocumentDraft } from "../types";

const store = vi.hoisted(() => ({
  addApplication: vi.fn(),
  addApplicationWithDrafts: vi.fn(),
  tracks: [{ id: "teaching", name: "Teaching", defaultTemplate: "Compact Technical", contactLinks: { portfolio: "https://example.test/portfolio" } }],
  profileItems: [
    { id: "p1", kind: "experience", title: "Teacher", description: "Planned lessons.", trackIds: ["teaching", "web"], trackDescriptions: { teaching: "Planned inquiry lessons.", web: "Unrelated track text." } },
    { id: "p2", kind: "project", title: "Website", description: "Built web apps.", trackIds: ["web"] },
    { id: "p3", kind: "contact", title: "Private", description: "private@example.test", trackIds: ["teaching"] }
  ],
  personalDetails: { fullName: "Example Candidate", city: "", country: "", phone: "", email: "private@example.test", linkedin: "", github: "", portfolio: "" }
}));

vi.mock("../store/AppStore", () => ({ useAppStore: () => store }));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("../lib/ai", () => ({ callAi: vi.fn() }));

const listing = "Gymnasielärare i matematik sökes till Exempelskolan. Ansök före januari.";
const aiDraft = { data: { title: "Matematiklärare", sections: [{ id: "summary", title: "Profil", content: "Planerade undersökande lektioner." }] } };
function ReviewRoute() {
  const { search } = useLocation();
  return <h1>Review route {search}</h1>;
}
function open() {
  render(<MemoryRouter initialEntries={["/applications/new"]}><Routes>
    <Route path="/applications/new" element={<NewApplication />} />
    <Route path="/documents" element={<ReviewRoute />} />
    <Route path="/applications" element={<h1>Application tracker</h1>} />
  </Routes></MemoryRouter>);
  fireEvent.change(screen.getByRole("textbox", { name: "Job description" }), { target: { value: listing } });
  return screen.getByRole("button", { name: "Draft CV & cover letter" });
}

beforeEach(() => {
  vi.clearAllMocks();
  store.addApplicationWithDrafts.mockResolvedValue(undefined);
  vi.mocked(callAi).mockImplementation(async (name) => name === "extractJob"
    ? { data: { company: "Exempelskolan", role: "Math teacher", deadline: "2027-01-02", fullDescription: "A substituted listing" } } as never
    : aiDraft as never);
});
afterEach(cleanup);

describe("New application shortcut", () => {
  it("uses a single action after language selection, saves both drafts, and opens their review", async () => {
    const submit = open();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Draft language" }));
    fireEvent.click(screen.getByRole("option", { name: "Swedish" }));
    expect(callAi).not.toHaveBeenCalled();
    fireEvent.click(submit);
    await screen.findByRole("heading", { name: /Review route .*language=Swedish/ });
    expect(vi.mocked(callAi).mock.calls.map(([name]) => name)).toEqual(["extractJob", "generateDocument", "generateDocument"]);
    expect(callAi).toHaveBeenNthCalledWith(1, "extractJob", { pastedText: listing });
    for (const [pos, type] of ["cv", "coverLetter"].entries()) {
      const [, payload] = vi.mocked(callAi).mock.calls[pos + 1];
      expect(payload).toEqual(expect.objectContaining({
        type, language: "Swedish", selectedTrackId: "teaching",
        job: { company: "Exempelskolan", role: "Math teacher", description: listing },
        profileItems: [{ id: "p1", kind: "experience", title: "Teacher", description: "Planned inquiry lessons.", trackIds: ["teaching"] }]
      }));
      expect(JSON.stringify(payload)).not.toContain("private@example.test");
      expect(JSON.stringify(payload)).not.toContain("https://example.test/portfolio");
    }
    const [application, drafts] = store.addApplicationWithDrafts.mock.calls[0] as [Application, DocumentDraft[]];
    expect(application).toMatchObject({ description: listing, deadline: "2027-01-02", status: "Documents generated" });
    expect(drafts.map((draft) => [draft.applicationId, draft.type, draft.language, draft.lifecycle])).toEqual([
      [application.id, "cv", "Swedish", "initial"], [application.id, "coverLetter", "Swedish", "initial"]
    ]);
    expect(drafts[0].contactLine).toContain("private@example.test");
    expect(store.addApplication).not.toHaveBeenCalled();
  });

  it("asks only for missing employer details before drafting and keeps the original advert", async () => {
    vi.mocked(callAi).mockResolvedValueOnce({ data: { role: "Teacher" } } as never);
    const submit = open();
    fireEvent.click(submit);
    await screen.findByRole("alert");
    expect(screen.getByRole("textbox", { name: "Job description" })).toHaveValue(listing);
    expect(screen.getByRole("textbox", { name: /Role \(English\)/ })).toHaveValue("Teacher");
    expect(callAi).toHaveBeenCalledTimes(1);
    expect(store.addApplicationWithDrafts).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox", { name: "Company" }), { target: { value: "Confirmed school" } });
    fireEvent.click(submit);
    await screen.findByRole("heading", { name: /Review route/ });
    expect(vi.mocked(callAi).mock.calls.map(([name]) => name)).toEqual(["extractJob", "generateDocument", "generateDocument"]);
  });

  it("keeps the pasted advert after a failed generation and creates no duplicate job on retry", async () => {
    vi.mocked(callAi).mockResolvedValueOnce({ data: { company: "Exempelskolan", role: "Math teacher" } } as never)
      .mockRejectedValueOnce(new Error("Service unavailable"));
    const submit = open();
    fireEvent.click(submit);
    await screen.findByRole("alert");
    expect(screen.getByRole("textbox", { name: "Job description" })).toHaveValue(listing);
    expect(store.addApplicationWithDrafts).not.toHaveBeenCalled();
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    await screen.findByRole("heading", { name: /Review route/ });
    expect(store.addApplicationWithDrafts).toHaveBeenCalledTimes(1);
  });

  it("saves a minimal tracked lead without contacting AI, and retries with the same record ID", async () => {
    store.addApplication.mockResolvedValue(undefined).mockRejectedValueOnce(new Error("Connection interrupted"));
    open();
    fireEvent.change(screen.getByRole("textbox", { name: "Job description" }), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Job details, URL or save only" }));
    const save = screen.getByRole("button", { name: "Save without analysis" });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Company" }), { target: { value: "Example school" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Role (English)" }), { target: { value: "Mathematics teacher" } });
    fireEvent.click(save);
    await screen.findByRole("alert");
    fireEvent.click(save);
    await screen.findByRole("heading", { name: "Application tracker" });
    expect(callAi).not.toHaveBeenCalled();
    expect(store.addApplicationWithDrafts).not.toHaveBeenCalled();
    expect(store.addApplication).toHaveBeenCalledTimes(2);
    const [first, second] = store.addApplication.mock.calls;
    expect(first[0].id).toBe(second[0].id);
    expect(second[0]).toMatchObject({
      company: "Example school", role: "Mathematics teacher", status: "Job added", description: "", trackId: "teaching"
    });
  });

  it("reuses record IDs if saving needs a retry", async () => {
    store.addApplicationWithDrafts.mockRejectedValueOnce(new Error("Connection interrupted"));
    const submit = open();
    fireEvent.click(submit);
    await screen.findByRole("alert");
    fireEvent.click(submit);
    await screen.findByRole("heading", { name: /Review route/ });
    const [first, second] = store.addApplicationWithDrafts.mock.calls;
    expect(first[0].id).toBe(second[0].id);
    expect(callAi).toHaveBeenCalledTimes(3);
    expect((first[1] as DocumentDraft[]).map((d) => d.id)).toEqual((second[1] as DocumentDraft[]).map((d) => d.id));
  });
});
