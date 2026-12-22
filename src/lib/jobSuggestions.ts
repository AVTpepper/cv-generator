import type { Application } from "../types";

export type JobSuggestion = {
  role: string;
  company: string;
  location: string;
  url: string;
  deadline?: string;
  description: string;
  notes?: string;
  requiresCoverLetter?: boolean;
  contactInfo?: string;
  applicationInstructions?: string;
};

const MAX_IMPORT_SIZE = 200_000;
const MAX_JOBS = 25;

export function suggestionUrl(input: unknown) {
  if (typeof input !== "string" || input.length > 2_048) return "";
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "https:" || url.username || url.password) return "";
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.+|fbclid|gclid|msclkid)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.href;
  } catch {
    return "";
  }
}

function field(value: unknown, limit: number, label: string, required = false) {
  if (value === undefined && !required) return "";
  if (typeof value !== "string" || value.trim().length > limit || (required && !value.trim())) {
    throw new Error(`${label} must be text, ${required ? "1" : "0"}–${limit} characters.`);
  }
  return value.trim();
}

export function parseJobSuggestions(input: string): JobSuggestion[] {
  if (input.length > MAX_IMPORT_SIZE) throw new Error("This batch is too large. Import fewer or shorter listings.");
  let rows: unknown;
  try {
    rows = JSON.parse(input);
  } catch {
    throw new Error("Paste a valid JSON list of job suggestions.");
  }
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > MAX_JOBS) {
    throw new Error(`Paste a JSON list containing 1–${MAX_JOBS} job suggestions.`);
  }
  return rows.map((row, i) => {
    try {
      if (typeof row !== "object" || !row || Array.isArray(row)) throw new Error("Expected a job object.");
      const { role, company, location, url, deadline, description, notes, requiresCoverLetter, contactInfo, applicationInstructions } = row as Record<string, unknown>;
      const source = suggestionUrl(url);
      if (!source) throw new Error("Use a direct HTTPS job listing URL without credentials.");
      const date = field(deadline, 10, "Deadline");
      if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString().slice(0, 10) !== date)) {
        throw new Error("Deadline must be a real date in YYYY-MM-DD format.");
      }
      const note = field(notes, 2_000, "Notes");
      const contact = field(contactInfo, 1_000, "Contact information");
      const instructions = field(applicationInstructions, 2_000, "Application instructions");
      if (requiresCoverLetter !== undefined && typeof requiresCoverLetter !== "boolean") {
        throw new Error("Requires cover letter must be true or false.");
      }
      return {
        role: field(role, 200, "Role", true),
        company: field(company, 200, "Company", true),
        location: field(location, 200, "Location"),
        url: source,
        description: field(description, 12_000, "Description"),
        ...(date ? { deadline: date } : {}),
        ...(note ? { notes: note } : {}),
        ...(contact ? { contactInfo: contact } : {}),
        ...(instructions ? { applicationInstructions: instructions } : {}),
        ...(typeof requiresCoverLetter === "boolean" ? { requiresCoverLetter } : {})
      };
    } catch (error) {
      throw new Error(`Job ${i + 1}: ${error instanceof Error ? error.message : "Invalid entry."}`);
    }
  });
}

export function deduplicateSuggestions(rows: JobSuggestion[], existing: Pick<Application, "url">[]) {
  const seen = new Set(existing.map((application) => suggestionUrl(application.url)).filter(Boolean));
  return rows.filter(({ url }) => {
    if (seen.has(url)) return false;
    seen.add(url);
    return true;
  });
}

/** The deterministic URL key and transaction prevent overwrites across tabs or reimports. */
export const MAX_PREPARED_SUGGESTIONS = 3;
export const canPrepareSuggestion = (job: Pick<JobSuggestion, "description">) => job.description.trim().length >= 20;

export async function suggestionRecord(job: JobSuggestion, trackId: string, createdAt: string, prepare = false): Promise<Application> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(job.url));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const queued = prepare && canPrepareSuggestion(job);
  return {
    ...job, id: `suggestion-${hex}`, trackId, createdAt, status: queued ? "Generating documents" : "Job added",
    ...(queued ? {
      prepareCoverLetter: true,
      statusChangedAt: createdAt,
      statusHistory: [{ status: "Job added", changedAt: createdAt }, { status: "Generating documents", changedAt: createdAt }]
    } : {})
  };
}
