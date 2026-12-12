import type { Application, DocumentDraft, Language, PersonalDetails, ProfileItem, Track } from "../types";
import { callAi } from "./ai";
import { cleanDocumentText, cleanSectionContent } from "./documentText";

const compactFilePart = (value: string) => value.trim().replace(/[^\p{L}\p{N}]+/gu, "");
const normalizeDocumentText = (value: string) => cleanDocumentText(value.replace(/[–—]/g, "-"));

export async function generateInitialDocument({
  application,
  type,
  profileItems,
  tracks,
  personalDetails,
  candidateName,
  language = "English",
  omitPersonalContact = false
}: {
  application: Application;
  type: "cv" | "coverLetter";
  profileItems: ProfileItem[];
  tracks: Track[];
  personalDetails: PersonalDetails;
  candidateName: string;
  language?: Language;
  omitPersonalContact?: boolean;
}): Promise<DocumentDraft> {
  const track = tracks.find((item) => item.id === application.trackId);
  const links = {
    linkedin: personalDetails.linkedin,
    github: personalDetails.github,
    portfolio: personalDetails.portfolio,
    ...track?.contactLinks
  };
  const result = await callAi<{ data: Pick<DocumentDraft, "title" | "sections" | "jobAnalysis" | "evidenceMatches" | "experienceScores" | "review"> }>(
    "generateDocument",
    {
      type,
      language,
      job: { company: application.company, role: application.role, description: application.description },
      profileItems,
      selectedTrackId: application.trackId,
      ...(!omitPersonalContact ? { personalDetails, trackSettings: track } : {
        trackSettings: { approvedTitles: track?.approvedTitles, writingGuidance: track?.writingGuidance }
      })
    }
  );
  const title = normalizeDocumentText(result.data.title);
  const contactLine = [
    [personalDetails.city, personalDetails.country].filter(Boolean).join(", "),
    personalDetails.phone,
    personalDetails.email,
    links.linkedin ? `LinkedIn: ${links.linkedin}` : "",
    links.github ? `GitHub: ${links.github}` : "",
    links.portfolio ? `Portfolio: ${links.portfolio}` : ""
  ].filter(Boolean).join(" | ");
  const typeName = type === "cv" ? "CV" : "CoverLetter";
  return {
    id: crypto.randomUUID(),
    applicationId: application.id,
    type,
    language,
    title,
    candidateName,
    fileName: [
      typeName,
      compactFilePart(title) || "ProfessionalTitle",
      compactFilePart(application.company) || "Company",
      compactFilePart(candidateName) || "Candidate"
    ].join("-"),
    contactLine,
    contactLinks: {
      ...links,
      included: { linkedin: true, github: true, portfolio: true }
    },
    titleApproved: false,
    lifecycle: "initial",
    template: track?.defaultTemplate ?? "Scandinavian Minimal",
    sections: result.data.sections.map((section) => {
      const sectionTitle = normalizeDocumentText(section.title);
      return {
        ...section,
        title: sectionTitle,
        content: cleanSectionContent(sectionTitle, normalizeDocumentText(section.content))
      };
    }),
    version: 1,
    createdAt: new Date().toISOString(),
    jobAnalysis: result.data.jobAnalysis,
    evidenceMatches: result.data.evidenceMatches,
    experienceScores: result.data.experienceScores,
    review: result.data.review
  };
}
