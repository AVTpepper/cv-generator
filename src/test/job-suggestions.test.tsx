import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DiscoverJobs } from "../pages/DiscoverJobs";
import { deduplicateSuggestions, parseJobSuggestions, suggestionUrl } from "../lib/jobSuggestions";

const { addJobSuggestions } = vi.hoisted(() => ({ addJobSuggestions: vi.fn() }));
const listing = { role: "Illustrator", company: "Example Studio", location: "Remote", url: "https://example.com/jobs/1?utm_source=newsletter", deadline: "2099-12-31", notes: "Check portfolio requirement." };
const existing = { ...listing, role: "Already saved", url: "https://example.com/jobs/2/" };

vi.mock("../store/AppStore", () => ({
  useAppStore: () => ({ loading: false, applications: [existing], tracks: [{ id: "design", name: "Design" }], addJobSuggestions })
}));

afterEach(() => { cleanup(); addJobSuggestions.mockReset(); });

function openImporter() {
  render(<MemoryRouter><Routes><Route path="/" element={<DiscoverJobs />} /><Route path="/applications" element={<h1>Review queue</h1>} /></Routes></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Import suggestions" }));
  return screen.getByRole("textbox", { name: "Job suggestions JSON" });
}

describe("Private suggestion import", () => {
  it("normalizes tracking links but retains job-specific parameters and rejects unsafe URLs", () => {
    expect(suggestionUrl("https://example.com/jobs/1/?ref=3&utm_source=a&job=2#top")).toBe("https://example.com/jobs/1?job=2&ref=3");
    expect(suggestionUrl("https://user:password@example.com/example")).toBe("");
    expect(suggestionUrl("javascript:alert(1)")).toBe("");
    expect(suggestionUrl("http://example.com/jobs/1")).toBe("");
  });

  it("validates the entire input before write and points to the invalid row", () => {
    expect(() => parseJobSuggestions(JSON.stringify([listing, { ...listing, deadline: "2026-02-30" }]))).toThrow("Job 2: Deadline must be a real date");
    expect(() => parseJobSuggestions(JSON.stringify([{ ...listing, requiresCoverLetter: "false" }]))).toThrow("true or false");
    expect(() => parseJobSuggestions("[]")).toThrow("1–25");
    expect(parseJobSuggestions(JSON.stringify([{ ...listing, requiresCoverLetter: true, contactInfo: "Apply on site", applicationInstructions: "Attach your portfolio." }]))[0]).toMatchObject({
      requiresCoverLetter: true, contactInfo: "Apply on site", applicationInstructions: "Attach your portfolio."
    });
  });

  it("deduplicates within the batch and against existing applications", () => {
    const rows = parseJobSuggestions(JSON.stringify([listing, { ...listing, url: "https://example.com/jobs/1" }, existing]));
    expect(deduplicateSuggestions(rows, [existing])).toEqual([rows[0]]);
  });

  it("previews without writing, then saves only unseen suggestions and links back to the tracker", async () => {
    const input = openImporter();
    addJobSuggestions.mockResolvedValue(1);
    fireEvent.change(input, { target: { value: JSON.stringify([listing, existing]) } });
    fireEvent.click(screen.getByRole("button", { name: "Preview suggestions" }));
    expect(screen.getByText("1 new · 1 duplicates skipped")).toBeVisible();
    expect(screen.getByText("Check portfolio requirement.")).toBeVisible();
    expect(addJobSuggestions).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save suggestions" }));
    expect(addJobSuggestions).toHaveBeenCalledWith([expect.objectContaining({ url: "https://example.com/jobs/1" })], "design");
    expect(await screen.findByText(/1 job suggestion saved as Job added/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Open tracker" })).toHaveAttribute("href", "/applications");
  });

  it("queues description-backed suggestions and opens the tracker after explicit preparation", async () => {
    const input = openImporter();
    const description = "Build accessible React pages, improve tests, and collaborate on backend APIs.";
    addJobSuggestions.mockResolvedValue(1);
    fireEvent.change(input, { target: { value: JSON.stringify([{ ...listing, description }, existing]) } });
    fireEvent.click(screen.getByRole("button", { name: "Preview suggestions" }));
    expect(addJobSuggestions).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save & prepare drafts" }));
    expect(addJobSuggestions).toHaveBeenCalledWith([expect.objectContaining({ description })], "design", true);
    expect(await screen.findByRole("heading", { name: "Review queue" })).toBeVisible();
  });

  it("limits the paid queue and keeps save-only available", () => {
    const input = openImporter();
    const jobs = Array.from({ length: 4 }, (_, i) => ({
      ...listing, url: `https://example.com/roles/${i}`, description: "Build and test front-end features in React."
    }));
    fireEvent.change(input, { target: { value: JSON.stringify(jobs) } });
    fireEvent.click(screen.getByRole("button", { name: "Preview suggestions" }));
    expect(screen.getByRole("button", { name: "Save & prepare drafts" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save suggestions" })).toBeEnabled();
  });

  it("keeps the input after a failed save", async () => {
    const input = openImporter();
    const payload = JSON.stringify([listing]);
    addJobSuggestions.mockRejectedValue(new Error("offline"));
    fireEvent.change(input, { target: { value: payload } });
    fireEvent.click(screen.getByRole("button", { name: "Preview suggestions" }));
    fireEvent.click(screen.getByRole("button", { name: "Save suggestions" }));
    expect(await screen.findByText(/Couldn’t save suggestions/)).toBeVisible();
    expect(input).toHaveValue(payload);
    expect(screen.getByRole("button", { name: "Save suggestions" })).toBeEnabled();
  });
});
