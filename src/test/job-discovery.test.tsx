import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildJobSearchUrl, externalJobSources, normalizeJobResults } from "../lib/jobDiscovery";
import { DiscoverJobs } from "../pages/DiscoverJobs";
import { NewApplication } from "../pages/NewApplication";

vi.mock("../store/AppStore", () => ({
  useAppStore: () => ({ applications: [], tracks: [], profileItems: [], personalDetails: {}, addApplication: vi.fn(), addApplicationWithDrafts: vi.fn() })
}));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ user: null }) }));

const listing = {
  id: "1234", headline: "Matematiklärare", webpage_url: "https://arbetsformedlingen.se/platsbanken/annonser/1234",
  employer: { name: "Exempelskolan" }, workplace_address: { city: "Malmö", municipality_code: "1280" },
  description: { text: "Vi söker en matematiklärare för nästa läsår med erfarenhet av undervisning." },
  application_deadline: "2099-12-30T23:59:59"
};

function show() {
  render(<MemoryRouter initialEntries={["/discover"]}><Routes>
    <Route path="/discover" element={<DiscoverJobs />} />
    <Route path="/applications/new" element={<NewApplication />} />
  </Routes></MemoryRouter>);
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Job source integration", () => {
  it("uses explicit Platsbanken parameters and public sources for each area", () => {
    const malmo = new URL(buildJobSearchUrl("lärare & pedagog", "Malmö"));
    expect(malmo.searchParams.get("municipality")).toBe("1280");
    expect(malmo.searchParams.get("q")).toBe("lärare & pedagog");
    expect(new URL(buildJobSearchUrl("designer", "Remote")).searchParams.get("remote")).toBe("true");
    const external = externalJobSources("Math teacher", "Copenhagen");
    expect(new URL(external.find((source) => source.name === "LinkedIn Jobs")!.url).searchParams.get("location")).toBe("Copenhagen");
    expect(new URL(external.find((source) => source.name.includes("Jobindex"))!.url).searchParams.get("q")).toBe("Math teacher");
    expect(external.some((source) => source.name === "Arbeidstilsynet")).toBe(true);
    expect(external.some((source) => source.name === "NAV Arbeidsplassen")).toBe(true);
  });

  it("keeps local multi-location jobs but excludes stale, duplicate and untrusted links", () => {
    const matches = normalizeJobResults({ hits: [
      listing, listing,
      { ...listing, id: "other", workplace_address: { municipality_code: "1480" } },
      { ...listing, id: "multi", workplace_address: { municipality_code: "1480" }, workplace_addresses: [{ municipality_code: "1280" }] },
      { ...listing, id: "expired", application_deadline: "2026-12-11T23:59:59" },
      { ...listing, id: "removed", removed: true },
      { ...listing, id: "unsafe", webpage_url: "https://arbetsformedlingen.se@bad.example/platsbanken/annonser/1" }
    ] }, "Malmö", new Date("2026-12-12T10:00:00Z"));
    expect(matches.map((item) => item.id)).toEqual(["1234", "multi"]);
  });

  it("does not fetch until search, then opens the real New Application page prefilled", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ hits: [listing] }) });
    vi.stubGlobal("fetch", fetch);
    show();
    const keywords = screen.getByRole("textbox", { name: "Job title or keywords" });
    fireEvent.change(keywords, { target: { value: "lärare" } });
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Search Platsbanken" }));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get("q")).toBe("lärare");
    expect(fetch.mock.calls[0][1].credentials).toBe("omit");
    await screen.findByRole("heading", { name: "Matematiklärare" });
    fireEvent.click(screen.getByRole("link", { name: "Prepare application" }));
    const advert = await screen.findByRole("textbox", { name: "Job description" });
    expect(advert).toHaveValue(listing.description.text);
    fireEvent.click(screen.getByRole("button", { name: "Job details, URL or save only" }));
    expect(screen.getByRole("textbox", { name: "Company" })).toHaveValue("Exempelskolan");
    expect(screen.getByRole("textbox", { name: "Job listing URL" })).toHaveValue(listing.webpage_url);
  });

  it("shows Copenhagen as outbound sources rather than making an unverified API request", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    show();
    fireEvent.change(screen.getByRole("textbox", { name: "Job title or keywords" }), { target: { value: "teacher" } });
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Search area" }));
    fireEvent.click(screen.getByRole("option", { name: "Copenhagen" }));
    expect(within(screen.getByRole("alert")).getByText(/Copenhagen listings open/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Search Platsbanken" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Jobindex Denmark" })).toHaveAttribute("target", "_blank");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps external sources usable if the Swedish API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    show();
    fireEvent.change(screen.getByRole("textbox", { name: "Job title or keywords" }), { target: { value: "teacher" } });
    fireEvent.click(screen.getByRole("button", { name: "Search Platsbanken" }));
    expect(await screen.findByText(/Platsbanken didn’t respond/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "NAV Arbeidsplassen" })).toBeVisible();
  });
});
