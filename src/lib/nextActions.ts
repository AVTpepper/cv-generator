import { addDays, format, isValid, parseISO, startOfDay } from "date-fns";
import type { Application, Reminder } from "../types";

type ActionKind = "deadline" | "reminder" | "undated";

export type NextAction = {
  id: string;
  kind: ActionKind;
  role: string;
  company?: string;
  trackId?: string;
  detail: string;
  dueDate?: Date;
  timing: "Overdue" | "Today" | "Upcoming" | "No deadline";
  href: string;
  linkLabel: string;
};

const preparationStatuses = new Set<Application["status"]>([
  "Job added", "Generating documents", "Documents generated",
]);

function datedValue(value?: string) {
  // Date-only adverts are local calendar dates, not midnight UTC.
  if (!value || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value)) return undefined;
  const parsed = parseISO(value);
  return isValid(parsed) ? parsed : undefined;
}

export function dateLabel(date: Date) {
  return format(date, "d MMM yyyy");
}

export function buildNextActions(
  applications: Application[],
  reminders: Reminder[],
  now = new Date(),
): NextAction[] {
  const today = startOfDay(now);
  const afterWeek = addDays(today, 7);
  const timing = (d: Date) => {
    const day = startOfDay(d);
    return day < today ? "Overdue" as const : day.getTime() === today.getTime() ? "Today" as const : "Upcoming" as const;
  };
  const roles = new Map(applications.map((application) => [application.id, application]));
  const actions: NextAction[] = [];

  for (const app of applications) {
    if (!preparationStatuses.has(app.status)) continue;
    const dueDate = datedValue(app.deadline);
    if (dueDate && dueDate >= afterWeek) continue;
    const review = app.status === "Documents generated";
    actions.push({
      id: `job:${app.id}`, kind: dueDate ? "deadline" : "undated", role: app.role,
      company: app.company, trackId: app.trackId, dueDate,
      detail: review ? "Review drafts before applying" : app.status === "Generating documents" ? "Check document progress" : "Prepare your application",
      timing: dueDate ? timing(dueDate) : "No deadline",
      href: review ? `/documents?applicationId=${encodeURIComponent(app.id)}` : "/applications",
      linkLabel: review ? "Review drafts" : "Applications",
    });
  }

  for (const reminder of reminders) {
    if (reminder.done) continue;
    const dueDate = datedValue(reminder.dueAt);
    if (!dueDate || dueDate >= afterWeek) continue;
    const app = roles.get(reminder.applicationId);
    actions.push({
      id: `reminder:${reminder.id}`, kind: "reminder", role: reminder.title,
      company: app?.company, trackId: app?.trackId, dueDate,
      detail: app?.role ? `Reminder for ${app.role}` : "Reminder",
      timing: timing(dueDate), href: "#application-reminders", linkLabel: "Reminders",
    });
  }

  return actions.sort((a, b) => {
    const difference = (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity);
    return (Number.isNaN(difference) ? 0 : difference) || a.id.localeCompare(b.id);
  });
}
