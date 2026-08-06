import type { Application } from "../types";

export type ApplicationDateField = "applied" | "added" | "updated";

export function getApplicationDate(application: Application, field: ApplicationDateField) {
  if (field === "added") return application.createdAt;
  if (field === "updated") return application.statusChangedAt ?? application.createdAt;
  return application.statusHistory
    ?.filter((event) => event.status === "Applied")
    .map((event) => event.changedAt)
    .sort()
    .at(0);
}

export function isInMonth(value: string | undefined, month: string) {
  if (!month) return true;
  return Boolean(value?.startsWith(`${month}-`));
}
