import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { z } from "zod";

initializeApp();
const openAiKey = defineSecret("OPENAI_API_KEY");
const region = "europe-west1";
const uuidPattern = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const parenthesizedEvidencePattern = new RegExp(
  `\\s*\\(\\s*(?:referenced\\s+in\\s+(?:my\\s+)?profile\\s+summary\\s+)?IDs?\\s*:\\s*${uuidPattern}(?:\\s*(?:,|;)?\\s*(?:and\\s+)?${uuidPattern})*\\s*\\)`,
  "gi"
);
const cleanDocumentText = (value: unknown) => typeof value === "string"
  ? value
    .replace(/\s*\[\s*profileItemIds?\s*:\s*[^\]]+\]/gi, "")
    .replace(parenthesizedEvidencePattern, "")
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
  : value;
const cleanSectionContent = (title: unknown, content: unknown) => {
  const cleanedTitle = String(cleanDocumentText(title) ?? "").trim().replace(/^#+\s*/, "").toLowerCase();
  const lines = String(cleanDocumentText(content) ?? "").split("\n");
  const firstLine = (lines[0] ?? "").trim().replace(/^#+\s*/, "").toLowerCase();
  if (firstLine === cleanedTitle) lines.shift();
  return lines.join("\n").replace(/^\s*\n/, "");
};

function requireUser(request: { auth?: { uid: string } }) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in before using AI features.");
  return request.auth.uid;
}

async function requireAiAccess(request: { auth?: { uid: string; token?: Record<string, unknown> } }) {
  const uid = requireUser(request);
  if (request.auth?.token?.aiAccess === true) return uid;
  const user = await getFirestore().collection("users").doc(uid).get();
  if (user.data()?.aiEnabled !== true) {
    throw new HttpsError("permission-denied", "AI access is not enabled for this account.");
  }
  return uid;
}

async function openAi(prompt: string, system: string, model = "gpt-5-mini") {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${openAiKey.value()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      instructions: system,
      input: `Return the result as valid JSON matching the structure described in the instructions.\n\n${prompt}`,
      text: { format: { type: "json_object" } }
    })
  });
  if (!response.ok) {
    console.error("OpenAI error", response.status, await response.text());
    throw new HttpsError("internal", "AI generation failed. Please try again.");
  }
  const body = await response.json() as {
    output_text?: string;
    output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const outputText = body.output_text
    ?? body.output?.flatMap((item) => item.content ?? []).find((item) => item.type === "output_text")?.text
    ?? body.output?.flatMap((item) => item.content ?? []).find((item) => typeof item.text === "string")?.text;
  if (!outputText) {
    console.error("OpenAI response contained no text output", JSON.stringify(body));
    throw new HttpsError("internal", "AI returned an empty response.");
  }
  try {
    return { data: JSON.parse(outputText), usage: body.usage ?? {} };
  } catch {
    console.error("OpenAI response was not valid JSON", outputText);
    throw new HttpsError("internal", "AI returned an invalid structured response. Please try again.");
  }
}

const generateSchema = z.object({
  type: z.enum(["cv", "coverLetter", "email", "answer"]),
  language: z.enum(["English", "Swedish", "Danish", "Norwegian"]),
  job: z.object({ company: z.string(), role: z.string(), description: z.string().max(60000) }),
  profileItems: z.array(z.object({
    id: z.string(), kind: z.string(), title: z.string(), organization: z.string().optional(),
    startDate: z.string().optional(), endDate: z.string().optional(),
    description: z.string(), trackIds: z.array(z.string()), shared: z.boolean().optional(),
    trackDescriptions: z.record(z.string(), z.string()).optional()
  })).max(150),
  selectedTrackId: z.string(),
  personalDetails: z.object({
    fullName: z.string(), city: z.string(), country: z.string(), phone: z.string(), email: z.string()
  }).optional(),
  trackSettings: z.object({
    contactLinks: z.object({ github: z.string().optional(), portfolio: z.string().optional(), linkedin: z.string().optional() }).optional(),
    approvedTitles: z.array(z.string()).optional(),
    writingGuidance: z.string().optional()
  }).optional(),
  targetSection: z.object({ id: z.string(), title: z.string(), currentContent: z.string().max(30000) }).optional(),
  feedback: z.string().max(5000).optional(),
  currentDocument: z.string().max(60000).optional(),
  preferences: z.string().max(10000).optional(),
  question: z.string().max(10000).optional(),
  questions: z.array(z.string().min(1).max(10000)).min(1).max(20).nullish()
});

export const generateDocument = onCall({ region, secrets: [openAiKey], timeoutSeconds: 300 }, async (request) => {
  const uid = await requireAiAccess(request);
  const input = generateSchema.parse(request.data);
  const writingSnapshot = await getFirestore().collection("users").doc(uid).collection("settings").doc("writing").get();
  const learnedPreferences = writingSnapshot.exists ? writingSnapshot.data() : {};
  const allowedProfile = input.profileItems
    .filter((item) => item.shared || item.trackIds.includes(input.selectedTrackId))
    .map((item) => ({ ...item, description: item.trackDescriptions?.[input.selectedTrackId] || item.description }));
  const system = `You are an evidence-first CV positioning system for Sweden, Denmark, Norway, and the USA.
Write in ${input.language}. Create a ${input.type}. Never invent facts, metrics, credentials, tools, or experience.
Use only the supplied profile facts. Keep technical skills out of unrelated teaching applications.
Treat each supplied profile item as an immutable factual record:
- Copy organization, startDate, endDate, credentials, language proficiency, and role title exactly when used. Never estimate, round, reinterpret, or "correct" them.
- If a startDate or endDate is absent, omit that part of the date range. Never derive dates from phrases such as "five years" and never write "approximate".
- Never merge multiple records into a new experience, employer, qualification, date range, or synthetic entry such as "Various roles".
- For language items, copy the supplied proficiency verbatim. Never infer proficiency from geography, nationality, related languages, or the job advert.
- Job-advert requirements may guide selection and phrasing, but they are not facts about the candidate.
Follow this decision pipeline before writing:
1. Analyze the job into role, industry, employmentType, employerProblem, mustHave, niceToHave, technicalSkills, softSkills, values, and responsibilities.
2. Map every must-have and important responsibility to exact profile evidence. Use profile item IDs. Mark unsupported requirements "none"; never fill gaps by inference.
3. Score every relevant experience and project from 0-100 for this role, with a short evidence-based reason.
4. Generate each section independently, ordering and weighting facts by those scores. Omit irrelevant content. Reframe facts for the employer's problem without changing them.
5. Review as a recruiter: verify every claim, relevance, ordering, clarity, repetition, jargon, and exaggeration. Silently apply safe improvements.
6. Review for ATS: natural keyword coverage, missing requirements, standard sections, readability, and compatibility. Never keyword-stuff.
For a CV, the JSON title is the candidate's honest professional title, not the advertised position. Adapt it from the candidate's strongest relevant real experience (for example, "Full Stack Web Developer" or "Frontend Developer & Designer"). Never imply they already hold the advertised role unless their profile supports it.
Previously approved titles in trackSettings are good guidance when relevant, but still tailor the suggestion to the evidence and job.
Honor the supplied learnedPreferences for wording and section organization. A styleProfile describes visual defaults already applied by the client; do not mention it in CV text.
Profile item IDs are internal evidence metadata. Put them only in evidenceMatches and experienceScores. Never include IDs, UUIDs, evidence citations, or annotations such as "[profileItemId: ...]", "(ID: ...)", or "(IDs: ...)" in title, contactLine, section titles, or section content.
For a CV, create contactLine deterministically from personalDetails and the selected track's contactLinks. Use one concise line such as "City, Country | phone | email | LinkedIn | GitHub | portfolio". Omit missing parts and never invent details.
For CVs, include start and end years for every professional experience, education, and certification whenever supplied. Never omit supplied dates.
In Experience, Education, and Certifications, begin every entry with a separate header line formatted exactly as "Role or qualification | Organization | Start–End". Follow it with concise achievement or context lines.
Include a short Interests section when relevant interest facts are supplied. Do not invent interests.
Include multiple relevant projects when the profile supports them. Do not arbitrarily limit the Projects section to one project.
Use the short ASCII hyphen "-" everywhere. Never use an en dash or em dash.
Use lightweight Markdown inside section content when formatting helps: **text** for bold, ## for a subheading, and "- " for a list item. Keep formatting consistent and restrained.
The section title is rendered separately. Never repeat it as the first line of section content.
Aim for a complete CV that naturally fits 2-3 A4 pages. Do not remove relevant supported experience merely to force a one-page result.
${input.targetSection ? `Regenerate only the requested section "${input.targetSection.title}". Return exactly one section with id "${input.targetSection.id}". Improve its relevance while preserving supported facts and useful existing formatting. Do not rewrite any other section.` : ""}
${input.feedback ? `Revise the supplied currentDocument according to this direct user feedback: "${input.feedback}". Preserve good existing content and formatting unless the feedback requires changing it. Never introduce unsupported facts.` : ""}
${input.type === "answer" && input.questions?.length ? `Answer every supplied application question. Create exactly one section per question, in the same order. Use the full question as the section title and a concise, ready-to-paste response as its content. Ground every statement in the supplied profile facts and selected career track; clearly avoid or qualify anything unsupported. Do not write a CV, cover letter, or generic application summary.` : ""}
Return JSON: {"title":string,"contactLine":string,"sections":[{"id":string,"title":string,"content":string}],"jobAnalysis":{"role":string,"industry":string,"employmentType":string,"employerProblem":string,"mustHave":string[],"niceToHave":string[],"technicalSkills":string[],"softSkills":string[],"values":string[],"responsibilities":string[]},"evidenceMatches":[{"requirement":string,"evidence":string[],"profileItemIds":string[],"strength":"strong"|"partial"|"none"}],"experienceScores":[{"profileItemId":string,"title":string,"score":number,"reason":string}],"review":{"recruiterScore":number,"atsScore":number,"supportedClaims":boolean,"strengths":string[],"improvements":string[],"missingRequirements":string[],"keywordCoverage":string[],"warnings":string[]}}.
For non-CV documents and target-section regeneration, still return the decision fields when possible. Scores must be integers from 0-100.`;
  const result = await openAi(JSON.stringify({ ...input, profileItems: allowedProfile, learnedPreferences }), system, "gpt-5.1");
  result.data.title = cleanDocumentText(result.data?.title);
  result.data.contactLine = cleanDocumentText(result.data?.contactLine);
  if (Array.isArray(result.data?.sections)) {
    result.data.sections = result.data.sections.map((section: Record<string, unknown>) => ({
      ...section,
      title: cleanDocumentText(section.title),
      content: cleanSectionContent(section.title, section.content)
    }));
  }
  const styleProfile = learnedPreferences?.styleProfile;
  if (styleProfile && Array.isArray(result.data?.sections)) {
    result.data.sections = result.data.sections.map((section: Record<string, unknown>) => ({ ...section, style: styleProfile }));
  }
  await getFirestore().collection("users").doc(uid).collection("usage").add({
    feature: `generate_${input.type}`, ...result.usage, createdAt: new Date()
  });
  return result;
});

export const analyzeJob = onCall({ region, secrets: [openAiKey], timeoutSeconds: 60 }, async (request) => {
  const uid = await requireAiAccess(request);
  const input = z.object({ description: z.string().min(20).max(60000), role: z.string().optional(), company: z.string().optional() }).parse(request.data);
  const result = await openAi(JSON.stringify(input), `Analyze the job without writing a CV. Do not infer facts not supported by the advert.
Identify the employer's real problem in one concise sentence.
Return JSON: {"role":string,"industry":string,"employmentType":string,"employerProblem":string,"mustHave":string[],"niceToHave":string[],"technicalSkills":string[],"softSkills":string[],"values":string[],"responsibilities":string[]}. Use empty strings or arrays for missing information.`, "gpt-5-mini");
  await getFirestore().collection("users").doc(uid).collection("usage").add({ feature: "analyze_job", ...result.usage, createdAt: new Date() });
  return result;
});

const titleSuggestionSchema = z.object({
  language: z.enum(["English", "Swedish", "Danish", "Norwegian"]),
  job: z.object({ company: z.string(), role: z.string(), description: z.string().max(60000) }),
  profileItems: z.array(z.object({
    kind: z.string(), title: z.string(), organization: z.string().optional(),
    description: z.string(), trackIds: z.array(z.string()), shared: z.boolean().optional()
  })).max(150),
  selectedTrackId: z.string(),
  approvedTitles: z.array(z.string()).optional()
});

export const suggestProfessionalTitles = onCall({ region, secrets: [openAiKey], timeoutSeconds: 60 }, async (request) => {
  const uid = await requireAiAccess(request);
  const input = titleSuggestionSchema.parse(request.data);
  const relevantProfile = input.profileItems.filter((item) => item.shared || item.trackIds.includes(input.selectedTrackId));
  const result = await openAi(JSON.stringify({ ...input, profileItems: relevantProfile }),
    `Suggest 5 concise professional titles in ${input.language}. Base them on the candidate's real, relevant experience - not merely the advertised job title.
Never imply unsupported seniority, credentials, or experience. Previously approved titles are useful guidance. Make the suggestions meaningfully distinct.
Return JSON: {"suggestions": string[]}.`, "gpt-5-mini");
  await getFirestore().collection("users").doc(uid).collection("usage").add({
    feature: "suggest_titles", ...result.usage, createdAt: new Date()
  });
  return result;
});

const extractSchema = z.object({
  url: z.string().url().nullish(),
  pastedText: z.string().max(60000).nullish()
});
export const extractJob = onCall({ region, secrets: [openAiKey], timeoutSeconds: 180 }, async (request) => {
  const uid = await requireAiAccess(request);
  const parsedInput = extractSchema.safeParse(request.data);
  if (!parsedInput.success) {
    throw new HttpsError("invalid-argument", "Provide a valid job listing URL or pasted job advert.");
  }
  const input = parsedInput.data;
  let source = input.pastedText ?? "";
  if (!source && input.url) {
    const response = await fetch(input.url, { headers: { "User-Agent": "CareerCanvas/1.0" }, redirect: "follow" });
    if (!response.ok) throw new HttpsError("failed-precondition", "This website blocked extraction. Paste the advert instead.");
    source = (await response.text()).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").slice(0, 60000);
  }
  if (!source) throw new HttpsError("invalid-argument", "Provide a URL or pasted job advert.");
  const result = await openAi(source, `Extract the job advert in any language and identify its original language.
Always return role, fullDescription, contactInfo, and applicationInstructions in English, even when the source is not English.
Also preserve the full source-language job description without translating it in originalFullDescription.
If the source is English, return an empty originalFullDescription instead of duplicating fullDescription.
Return JSON with company, role, location, salary, deadline, language, contactInfo, applicationInstructions, requiresCoverLetter, fullDescription, and originalFullDescription.
contactInfo must contain only explicitly stated recruiter/contact names, email addresses, phone numbers, or contact channels, translated to English where necessary.
applicationInstructions must concisely preserve how to apply, required documents, reference numbers, screening questions, and other explicit submission requirements, translated to English.
requiresCoverLetter must be true only when the advert explicitly requires or requests a cover letter, personal letter, covering letter, motivation letter, or equivalent. Return false when it is optional or not mentioned.
Preserve all facts and meaning when translating. Use empty strings when values are absent. Do not infer missing facts.`, "gpt-5-mini");
  const explicitContactLines = source.split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => {
      if (!line || line.length > 400) return false;
      const hasEmail = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(line);
      const hasPhone = /(?:\+\d{1,3}[\s-]?)?(?:\(?\d{2,4}\)?[\s-]?){2,}\d{2,4}/.test(line)
        && (line.includes("+") || /\b(phone|mobile|tel|telephone|telefon|mobil)\b/i.test(line));
      const mentionsContact = /\b(contact|kontakt|questions|frågor|spørsmål|recruiter|rekryterare|hiring manager)\b/i.test(line);
      return hasEmail || hasPhone || mentionsContact;
    })
    .slice(0, 8);
  if (explicitContactLines.length) {
    const existingOriginal = typeof result.data.originalFullDescription === "string" ? result.data.originalFullDescription.trim() : "";
    const missing = explicitContactLines.filter((line) => !existingOriginal.toLowerCase().includes(line.toLowerCase()));
    result.data.originalFullDescription = [existingOriginal, ...missing].filter(Boolean).join("\n");
  }
  await getFirestore().collection("users").doc(uid).collection("usage").add({ feature: "extract_job", ...result.usage, createdAt: new Date() });
  return result;
});

export const learnFromEdits = onCall({ region, secrets: [openAiKey], timeoutSeconds: 180 }, async (request) => {
  const uid = await requireAiAccess(request);
  const schema = z.object({
    generated: z.string().max(50000), edited: z.string().max(50000),
    existingPreferences: z.string().max(10000).optional(),
    styleProfile: z.object({
      fontFamily: z.enum(["Helvetica", "Times-Roman", "Courier"]),
      fontSize: z.number().min(7).max(18),
      textAlign: z.enum(["left", "center", "right", "justify"])
    }).optional()
  });
  const input = schema.parse(request.data);
  const writingRef = getFirestore().collection("users").doc(uid).collection("settings").doc("writing");
  const existingSnapshot = await writingRef.get();
  const existingPreferences = existingSnapshot.exists ? existingSnapshot.data() : {};
  const result = await openAi(JSON.stringify({ ...input, existingPreferences }), `Compare the generated and edited texts and consolidate the result with existingPreferences.
Preserve prior preferences unless the latest edit clearly supersedes them. Deduplicate and reconcile overlapping guidance so learning accumulates across saved versions instead of replacing it.
Formatting includes use of bold text, subheadings, list structure, section ordering, spacing conventions, and punctuation.
Do not treat corrected facts as style preferences. Removing internal profileItemId annotations is a durable preference: employer-facing documents must never contain them.
Return JSON: {"preferences": string[], "formattingPreferences": string[], "approvedExamples": string[]}.`, "gpt-5-mini");
  await writingRef.set(
    { ...result.data, ...(input.styleProfile ? { styleProfile: input.styleProfile } : {}) },
    { merge: true }
  );
  return result;
});

export const importProfile = onCall({ region, secrets: [openAiKey], timeoutSeconds: 120 }, async (request) => {
  const uid = await requireAiAccess(request);
  const input = z.object({
    text: z.string().min(20).max(100000),
    trackId: z.string().min(1),
    trackName: z.string().min(1).max(100),
    existingItems: z.array(z.object({
      id: z.string(), kind: z.string(), title: z.string(), organization: z.string().optional(),
      startDate: z.string().optional(), endDate: z.string().optional(), description: z.string()
    })).max(200).optional()
  }).parse(request.data);
  const result = await openAi(
    JSON.stringify({ sourceText: input.text, existingItems: input.existingItems ?? [] }),
    `Parse this CV, LinkedIn export, or career profile. It may be in English, Swedish, Danish, or Norwegian.
Never invent, infer, embellish, or translate facts. Preserve concrete contact details, profile summaries, achievements, dates, interests, volunteering, languages, methods, and transferable experience where present.
Compare extracted facts with existingItems. Never silently overwrite. Classify every proposed item as add, update, duplicate, or conflict. For update, duplicate, or conflict include the matching existingId and explain why.
Return JSON: {"items":[{"kind":"contact"|"summary"|"experience"|"education"|"skill"|"language"|"project"|"certification"|"volunteering"|"interest","title":string,"organization":string,"startDate":string,"endDate":string,"description":string,"action":"add"|"update"|"duplicate"|"conflict","existingId":string,"reason":string}]}.
Assign all returned information to the career track "${input.trackName}". Omit empty or duplicate entries.`,
    "gpt-5.1"
  );
  await getFirestore().collection("users").doc(uid).collection("usage").add({
    feature: "import_profile", ...result.usage, createdAt: new Date()
  });
  return result;
});

export const deleteAccount = onCall({ region, timeoutSeconds: 300 }, async (request) => {
  const uid = requireUser(request);
  const db = getFirestore();
  await db.recursiveDelete(db.collection("users").doc(uid));
  try { await getStorage().bucket().deleteFiles({ prefix: `users/${uid}/` }); } catch (error) { console.warn("Storage cleanup", error); }
  await getAuth().deleteUser(uid);
  return { deleted: true };
});
