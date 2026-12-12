export const jobMarkets = ["Malmö", "Copenhagen", "Remote"] as const;
export type JobMarket = typeof jobMarkets[number];

export type FoundJob = {
  id: string;
  role: string;
  company: string;
  location: string;
  description: string;
  url: string;
  deadline: string;
};

type SearchHit = {
  id?: unknown;
  headline?: unknown;
  webpage_url?: unknown;
  application_deadline?: unknown;
  removed?: unknown;
  description?: { text?: unknown } | null;
  employer?: { name?: unknown; workplace?: unknown } | null;
  workplace_address?: { city?: unknown; municipality?: unknown; municipality_code?: unknown } | null;
  workplace_addresses?: Array<{ municipality_code?: unknown }> | null;
};

const clean = (value: unknown) => typeof value === "string" ? value.trim() : "";
const MALMO_CODE = "1280";
const JOBTECH_SEARCH = "https://jobsearch.api.jobtechdev.se/search";

function listingUrl(value: unknown) {
  try {
    const url = new URL(clean(value));
    if (url.protocol === "https:" && url.hostname === "arbetsformedlingen.se" &&
        !url.username && !url.password && !url.port && /^\/platsbanken\/annonser\/\d+\/?$/.test(url.pathname)) {
      return url.origin + url.pathname;
    }
  } catch { /* missing or malformed source link */ }
  return "";
}

export function buildJobSearchUrl(keywords: string, market: Exclude<JobMarket, "Copenhagen">) {
  const url = new URL(JOBTECH_SEARCH);
  url.searchParams.set("q", keywords.trim());
  url.searchParams.set("limit", "25");
  if (market === "Malmö") url.searchParams.set("municipality", MALMO_CODE);
  if (market === "Remote") url.searchParams.set("remote", "true");
  return url.toString();
}

function stockholmDate(now: Date) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(now);
}

export function normalizeJobResults(payload: unknown, market: JobMarket, now = new Date()): FoundJob[] {
  if (typeof payload !== "object" || !payload || !("hits" in payload) || !Array.isArray(payload.hits)) {
    throw new Error("Platsbanken returned an unexpected response.");
  }
  const today = stockholmDate(now);
  const seen = new Set<string>();
  const jobs: FoundJob[] = [];
  for (const hit of payload.hits as Array<SearchHit | null>) {
    if (!hit || hit.removed === true) continue;
    const id = clean(hit.id);
    const role = clean(hit.headline);
    const url = listingUrl(hit.webpage_url);
    const deadline = clean(hit.application_deadline).match(/^\d{4}-\d{2}-\d{2}(?=T|$)/)?.[0] ?? "";
    if (!id || !role || !url || seen.has(id) || (deadline && deadline < today)) continue;
    const address = hit.workplace_address;
    const malmo = clean(address?.municipality_code) === MALMO_CODE || (
      Array.isArray(hit.workplace_addresses) && hit.workplace_addresses.some((item) => clean(item?.municipality_code) === MALMO_CODE)
    );
    if (market === "Malmö" && !malmo) continue;
    seen.add(id);
    jobs.push({
      id, role, url, deadline,
      company: clean(hit.employer?.name) || clean(hit.employer?.workplace),
      location: market === "Malmö" ? "Malmö" : clean(address?.city) || clean(address?.municipality),
      description: clean(hit.description?.text)
    });
  }
  return jobs;
}

export async function searchOpenJobs(keywords: string, market: Exclude<JobMarket, "Copenhagen">, signal: AbortSignal) {
  const response = await fetch(buildJobSearchUrl(keywords, market), {
    signal, credentials: "omit", headers: { Accept: "application/json" }, referrerPolicy: "no-referrer"
  });
  if (!response.ok) throw new Error("Platsbanken search temporarily unavailable.");
  return normalizeJobResults(await response.json(), market);
}

function searchLink(base: string, params: Record<string, string>) {
  const link = new URL(base);
  for (const [key, value] of Object.entries(params)) if (value) link.searchParams.set(key, value);
  return link.toString();
}

export function externalJobSources(keywords: string, market: JobMarket) {
  const q = keywords.trim().slice(0, 100);
  return [
    { name: "Jobindex Denmark", detail: market === "Copenhagen" ? "Copenhagen-area job search" : "Danish job board", url: searchLink(
      market === "Copenhagen" ? "https://www.jobindex.dk/jobsoegning/storkoebenhavn" : "https://www.jobindex.dk/jobsoegning", { q }
    ) },
    { name: "LinkedIn Jobs", detail: "Opens LinkedIn’s own search; sign-in may be required", url: searchLink(
      "https://www.linkedin.com/jobs/search/", { keywords: q, location: market === "Remote" ? "" : market, f_WT: market === "Remote" ? "2" : "" }
    ) },
    { name: "NAV Arbeidsplassen", detail: "Norway’s broader job board", url: searchLink("https://arbeidsplassen.nav.no/stillinger", { q }) },
    { name: "Arbeidstilsynet", detail: "Norwegian Labour Inspection Authority’s own vacancies", url: "https://www.arbeidstilsynet.no/om-oss/ledige-stillinger/" },
    { name: "Workindenmark", detail: "Official Danish job portal", url: "https://www.workindenmark.dk/getting-started/finding-vacancies-in-denmark/use-our-job-portal" },
    { name: "City of Malmö", detail: "Municipal vacancies and schools", url: "https://malmo.se/jobb" },
    { name: "Copenhagen International School", detail: "Employer careers page", url: "https://www.copenhageninternational.school/about/careers/" },
    { name: "IKEA Malmö", detail: "Employer careers page", url: "https://jobs.ikea.com/en/search_jobs/Malm%C3%B6" }
  ];
}
