import { render, screen } from "@testing-library/react";
import { addDays, formatISO } from "date-fns";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { NextActions } from "../components/NextActions";
import type { Application, Track } from "../types";

const track: Track = { id: "education", name: "Teaching", color: "blue" };
const application: Application = {
  id: "id with spaces", role: "Math teacher", company: "Example school", location: "Malmö",
  description: "", trackId: track.id, status: "Documents generated", createdAt: new Date().toISOString(),
};

describe("Next actions card", () => {
  it("shows a source job's due date, track and direct draft review link", () => {
    const deadline = formatISO(addDays(new Date(), 1), { representation: "date" });
    render(<MemoryRouter><NextActions applications={[{ ...application, deadline }]} reminders={[]} tracks={[track]} /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Next actions" })).toBeVisible();
    expect(screen.getByText(/Example school · Teaching/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Review drafts for Math teacher" })).toHaveAttribute("href", "/documents?applicationId=id%20with%20spaces");
  });

  it("shows a quiet empty state when no action is due", () => {
    render(<MemoryRouter><NextActions applications={[{ ...application, status: "Applied" }]} reminders={[]} tracks={[track]} /></MemoryRouter>);
    expect(screen.getByText("Nothing needs your attention this week.")).toBeVisible();
  });
});
