import { callAi } from "./ai";
import { generateInitialDocument } from "./automaticDocuments";
import type { Application, Language, PersonalDetails, ProfileItem, Track } from "../types";

export type QuickJob = Pick<Application, "company" | "role" | "location" | "description" | "trackId">
  & Required<Pick<Application, "url" | "deadline" | "contactInfo" | "applicationInstructions" | "requiresCoverLetter">>;

const readText = (value: unknown) => typeof value === "string" ? value.trim() : "";

export function selectTrackFacts(profileItems: ProfileItem[], trackId: string) {
  return profileItems
    .filter((item) => item.kind !== "contact" && (item.shared || item.trackIds.includes(trackId)))
    .map(({ trackDescriptions, ...item }) => ({
      ...item, description: trackDescriptions?.[trackId] || item.description,
      trackIds: item.trackIds.includes(trackId) ? [trackId] : []
    }));
}

export async function prepareApplication({
  id, job, language, profileItems, tracks, personalDetails, candidateName, onDrafting
}: {
  id: string;
  job: QuickJob;
  language: Language;
  profileItems: ProfileItem[];
  tracks: Track[];
  personalDetails: PersonalDetails;
  candidateName: string;
  onDrafting: () => void;
}) {
  const relevantFacts = selectTrackFacts(profileItems, job.trackId);
  if (!tracks.some((track) => track.id === job.trackId) || !relevantFacts.length) {
    throw new Error("Add some experience or skills to the selected track in Master profile first.");
  }
  const pastedText = job.description.trim();
  if (pastedText.length < 20 || pastedText.length > 60_000) {
    throw new Error("Paste a job description between 20 and 60,000 characters.");
  }
  const cleaned = { ...job, company: job.company.trim(), role: job.role.trim() };
  const existingDetails = cleaned.company && cleaned.role;
  const extracted = existingDetails ? {} : (await callAi<{ data: Partial<QuickJob> }>(
    "extractJob", { pastedText }
  )).data;
  const deadline = readText(extracted.deadline);
  const details: QuickJob = {
    ...cleaned,
    company: cleaned.company || readText(extracted.company),
    role: cleaned.role || readText(extracted.role),
    location: cleaned.location || readText(extracted.location),
    deadline: cleaned.deadline || (/^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : ""),
    contactInfo: cleaned.contactInfo || readText(extracted.contactInfo),
    applicationInstructions: cleaned.applicationInstructions || readText(extracted.applicationInstructions),
    requiresCoverLetter: cleaned.requiresCoverLetter || extracted.requiresCoverLetter === true
  };
  if (!details.company || !details.role) return { kind: "needs-details" as const, details };

  onDrafting();
  const createdAt = new Date().toISOString();
  const jobRecord: Application = { ...details, id, status: "Job added", createdAt };
  const pair = await Promise.all((["cv", "coverLetter"] as const).map(async (type) => ({
    ...await generateInitialDocument({
      application: jobRecord, type, language, profileItems: relevantFacts, tracks, personalDetails, candidateName,
      omitPersonalContact: true
    }),
    id: `${id}-${type}`
  })));
  if (pair.some((draft) => !draft.title || !draft.sections.some((section) => section.content.trim()))) {
    throw new Error("The AI did not return two complete drafts. Check the advert and try again.");
  }
  const completedAt = new Date().toISOString();
  const jobAnalysis = pair[0].jobAnalysis ?? pair[1].jobAnalysis;
  const application: Application = {
    ...jobRecord, status: "Documents generated", statusChangedAt: completedAt,
    statusHistory: [
      { status: "Job added", changedAt: createdAt },
      { status: "Documents generated", changedAt: completedAt }
    ],
    ...(jobAnalysis ? { jobAnalysis } : {})
  };
  return { kind: "ready" as const, application, documents: pair };
}
