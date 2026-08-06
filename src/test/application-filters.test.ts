import { getApplicationDate, isInMonth } from "../lib/applicationFilters";
import type { Application } from "../types";

const application: Application = {
  id: "1", company: "Acme", role: "Developer", location: "Stockholm",
  description: "", status: "Interviewing", trackId: "track",
  createdAt: "2026-06-20T10:00:00.000Z",
  statusChangedAt: "2026-08-02T10:00:00.000Z",
  statusHistory: [
    { status: "Job added", changedAt: "2026-06-20T10:00:00.000Z" },
    { status: "Applied", changedAt: "2026-07-12T10:00:00.000Z" },
    { status: "Interviewing", changedAt: "2026-08-02T10:00:00.000Z" }
  ]
};

describe("application filters", () => {
  it("uses the applied history date even after the status changes", () => {
    expect(getApplicationDate(application, "applied")).toBe("2026-07-12T10:00:00.000Z");
    expect(isInMonth(getApplicationDate(application, "applied"), "2026-07")).toBe(true);
  });

  it("supports added and updated dates", () => {
    expect(getApplicationDate(application, "added")).toBe(application.createdAt);
    expect(getApplicationDate(application, "updated")).toBe(application.statusChangedAt);
  });
});
