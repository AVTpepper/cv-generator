import { describe, expect, it } from "vitest";
import { buildNextActions, dateLabel } from "../lib/nextActions";
import type { Application, Reminder } from "../types";

const now = new Date(2026, 11, 12, 14);
const app = (id: string, fields: Partial<Application> = {}): Application => ({
  id, role: `Role ${id}`, company: "Example", location: "Malmö", description: "",
  trackId: "teaching", status: "Job added", createdAt: "2026-12-01T10:00:00Z", ...fields,
});
const reminder = (id: string, fields: Partial<Reminder> = {}): Reminder => ({
  id, title: `Reminder ${id}`, applicationId: "review", done: false,
  dueAt: "2026-12-12T11:00:00", ...fields,
});

describe("next application actions", () => {
  it("orders overdue, same-day, upcoming and undated work, keeping the career track", () => {
    const result = buildNextActions(
      [app("rolling"), app("future", { deadline: "2026-12-18" }),
        app("review", { deadline: "2026-12-12", status: "Documents generated" }),
        app("past", { deadline: "2026-12-11" })],
      [reminder("check"), reminder("old", { done: true })], now,
    );
    expect(result.map(({ id, timing }) => [id, timing])).toEqual([
      ["job:past", "Overdue"], ["job:review", "Today"], ["reminder:check", "Today"],
      ["job:future", "Upcoming"], ["job:rolling", "No deadline"],
    ]);
    expect(result[1]).toMatchObject({ href: "/documents?applicationId=review", trackId: "teaching" });
    expect(dateLabel(result[1].dueDate!)).toBe("12 Dec 2026");
    expect(result[2]).toMatchObject({ href: "#application-reminders", detail: "Reminder for Role review" });
  });

  it("does not treat already-applied jobs, distant deadlines or completed reminders as tasks", () => {
    expect(buildNextActions(
      [app("applied", { status: "Applied", deadline: "2026-12-10" }),
        app("interview", { status: "Interviewing" }), app("offer", { status: "Offer" }),
        app("closed", { status: "Withdrawn" }), app("rejected", { status: "Rejected" }),
        app("next-week", { deadline: "2026-12-19" })],
      [reminder("late", { dueAt: "2026-12-19T13:00:00" }), reminder("done", { done: true })], now,
    )).toEqual([]);
  });

  it("does not invent a deadline when the saved value is malformed", () => {
    expect(buildNextActions([app("bad", { deadline: "2026-02-31" })], [reminder("bad", { dueAt: "" })], now))
      .toMatchObject([{ id: "job:bad", timing: "No deadline", dueDate: undefined }]);
  });
});
