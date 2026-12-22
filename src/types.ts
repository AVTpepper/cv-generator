export type Language = "English" | "Swedish" | "Danish" | "Norwegian";
export type Track = {
  id: string;
  name: string;
  color: string;
  contactLinks?: { github?: string; portfolio?: string; linkedin?: string };
  approvedTitles?: string[];
  defaultTemplate?: string;
  writingGuidance?: string;
};
export type PersonalDetails = {
  fullName: string;
  city: string;
  country: string;
  phone: string;
  email: string;
  linkedin: string;
  github: string;
  portfolio: string;
};
export type SourceCv = {
  id: string;
  trackId: string;
  fileName: string;
  storagePath: string;
  createdAt: string;
};
export type ImportChange = {
  id: string;
  trackId: string;
  itemId: string;
  action: "add" | "update";
  before?: ProfileItem;
  after: ProfileItem;
  createdAt: string;
};
export type ProfileItem = {
  id: string;
  kind: "contact" | "summary" | "experience" | "education" | "skill" | "language" | "project" | "certification" | "volunteering" | "interest";
  title: string;
  organization?: string;
  startDate?: string;
  endDate?: string;
  description: string;
  trackIds: string[];
  shared?: boolean;
  trackDescriptions?: Record<string, string>;
};
export type ApplicationStatus =
  | "Job added"
  | "Generating documents"
  | "Documents generated"
  | "Applied"
  | "Interviewing"
  | "Offer"
  | "Rejected"
  | "Withdrawn";
export type Application = {
  archivedAt?: string;
  id: string;
  company: string;
  role: string;
  location: string;
  url?: string;
  description: string;
  status: ApplicationStatus;
  trackId: string;
  createdAt: string;
  statusChangedAt?: string;
  statusHistory?: Array<{ status: ApplicationStatus; changedAt: string }>;
  deadline?: string;
  salary?: string;
  rejectionReason?: string;
  notes?: string;
  submittedDocumentIds?: string[];
  contactInfo?: string;
  applicationInstructions?: string;
  requiresCoverLetter?: boolean;
  documentGenerationError?: string;
  prepareCoverLetter?: boolean;
  jobAnalysis?: JobAnalysis;
};
export type JobAnalysis = {
  role: string;
  industry: string;
  employmentType: string;
  employerProblem: string;
  mustHave: string[];
  niceToHave: string[];
  technicalSkills: string[];
  softSkills: string[];
  values: string[];
  responsibilities: string[];
};
export type EvidenceMatch = {
  requirement: string;
  evidence: string[];
  profileItemIds: string[];
  strength: "strong" | "partial" | "none";
};
export type ExperienceScore = {
  profileItemId: string;
  title: string;
  score: number;
  reason: string;
};
export type CvReview = {
  recruiterScore: number;
  atsScore: number;
  supportedClaims: boolean;
  strengths: string[];
  improvements: string[];
  missingRequirements: string[];
  keywordCoverage: string[];
  warnings: string[];
};
export type CvSection = {
  id: string;
  title: string;
  content: string;
  style?: TextStyle;
};
export type TextStyle = {
  fontFamily?: "Helvetica" | "Times-Roman" | "Courier";
  fontSize?: number;
  textAlign?: "left" | "center" | "right" | "justify";
};
export type DocumentDraft = {
  archivedAt?: string;
  id: string;
  applicationId: string;
  type: "cv" | "coverLetter" | "email" | "answer";
  language: Language;
  title: string;
  fileName?: string;
  candidateName?: string;
  contactLine?: string;
  contactLinks?: {
    linkedin?: string;
    github?: string;
    portfolio?: string;
    included?: { linkedin: boolean; github: boolean; portfolio: boolean };
  };
  titleApproved?: boolean;
  lifecycle?: "initial" | "final";
  submitted?: boolean;
  template?: string;
  sections: CvSection[];
  version: number;
  createdAt: string;
  jobAnalysis?: JobAnalysis;
  evidenceMatches?: EvidenceMatch[];
  experienceScores?: ExperienceScore[];
  review?: CvReview;
};
export type Reminder = {
  archivedAt?: string;
  id: string;
  applicationId: string;
  title: string;
  dueAt: string;
  done: boolean;
};
