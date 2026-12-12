# Career Canvas

A multilingual CV generator and application tracker for Sweden, Denmark, Norway, and the USA. Career Canvas keeps one master profile, separates it into career tracks, and sends only track-relevant facts to OpenAI.

## Included

- Responsive React + TypeScript interface using Material UI
- Google and email/password authentication foundation
- Master profile with multi-track experience, education, skills, projects, and certifications
- CV/PDF and LinkedIn export import workflow foundation
- Job entry from pasted adverts or URL extraction
- Discover Jobs: official Platsbanken Malmö and remote searches, plus direct links to Jobindex, LinkedIn, NAV, Arbeidstilsynet and employer careers pages
- Kanban and table application tracking
- Explicit English, Swedish, Danish, or Norwegian output selection
- Structured CV editor, A4 preview, three black-and-white templates, and PDF download
- CV, cover-letter, recruiter-email, and application-answer generation endpoints
- Autosave/version data model and AI writing-preference extraction
- Reminders, dashboard, rejection/withdrawal reasons, and reusable answer-library data model
- Light/dark themes and three website palettes
- OpenAI usage records, complete data export, and server-side account deletion

When Firebase is configured, all application data is read and written beneath the authenticated user's own Firestore document. New accounts start empty.

## Local setup

Requirements: Node.js 22, npm, a Firebase account, and an OpenAI API key.

```powershell
npm install
npm --prefix functions install
Copy-Item .env.example .env.local
npm run dev
```

Open the local URL shown by Vite. Never put the OpenAI key in `.env.local` or any `VITE_` variable; browser variables are public.

## Firebase Blaze checklist

Complete these items in order:

- [ ] Go to [Firebase Console](https://console.firebase.google.com/) and create a project.
- [ ] Open **Project settings → General → Your apps**, add a Web app, and copy its configuration.
- [ ] Copy `.env.example` to `.env.local` and fill the six `VITE_FIREBASE_*` values.
- [ ] Rename `.firebaserc.example` to `.firebaserc` and replace `YOUR_FIREBASE_PROJECT_ID`.
- [ ] In **Build → Authentication → Sign-in method**, enable **Email/Password** and **Google**.
- [ ] Add `localhost` and the final Hosting domain under Authentication’s authorized domains.
- [ ] In **Build → Firestore Database**, create a database in a European region. `eur3` is a good multi-region choice for this project.
- [ ] In **Build → Storage**, create the default bucket.
- [ ] Upgrade the project to **Blaze**. Cloud Functions, Secret Manager, and outgoing OpenAI requests need billing.
- [ ] Install and sign into the Firebase CLI:

```powershell
npm install -g firebase-tools
firebase login
firebase use YOUR_FIREBASE_PROJECT_ID
```

- [ ] Store the OpenAI key in Firebase Secret Manager:

```powershell
firebase functions:secrets:set OPENAI_API_KEY
```

- [ ] When prompted, paste the key. Do not add it to source control.
- [ ] Review `firestore.rules` and `storage.rules`. They isolate every user under `users/{uid}`.
- [ ] Deploy manually:

```powershell
npm install
npm --prefix functions install
npm run build
npm --prefix functions run build
firebase deploy
```

- [ ] Open the Hosting URL printed by Firebase, sign in, and run one test generation.
- [ ] In Firestore, open your `users/{your-user-id}` document. New accounts receive `aiEnabled: false` automatically. Change it to `true` in the Firebase Console only for accounts allowed to spend your OpenAI key. Security rules prevent users from changing this permission themselves.
- [ ] In Google Cloud Console, create a small budget alert. The app records usage but intentionally does not impose a limit.
- [ ] Enable Firebase App Check before inviting external users.

## OpenAI model policy

Final documents use a quality-focused model. Extraction and edit-learning use a less expensive model. The key is declared as a Firebase function secret and is never included in the React bundle.

The generation function:

1. Requires an authenticated Firebase user.
2. Filters master-profile entries to the selected career track.
3. instructs the model never to invent facts, metrics, skills, or qualifications.
4. asks for structured JSON rather than free-form layout.
5. records token usage under the signed-in user.

Model names in `functions/src/index.ts` can be changed without touching the frontend.

## Suggested Firestore structure

```text
users/{uid}
  profile/main
  tracks/{trackId}
  profileItems/{itemId}
  applications/{applicationId}
    documents/{documentId}
    reminders/{reminderId}
  answerLibrary/{answerId}
  writingPreferences/main
  usage/{usageId}
```

An item may include several `trackIds`; transferable skills can therefore belong to both teaching and web development. A generation receives the user-selected language and track.

## Import behavior

Supported intake is an existing PDF CV, a LinkedIn PDF/data export, pasted text, or the manual profile form. Direct LinkedIn scraping is deliberately excluded. URL extraction may be blocked by a job site, so the interface always offers pasted text as the dependable fallback.

## Discover Jobs

The authenticated app offers in-app public results from [Arbetsförmedlingen JobSearch](https://data.arbetsformedlingen.se/dataservice/jobsearch/), which can be searched directly from the browser. Queries send only the entered keywords and geographical or remote filter, without cookies or profile data. The remote flag can include hybrid work. Opening an advert does not save it, and choosing Prepare application only prefills the form, without invoking AI or submitting an application.

Jobindex Denmark, LinkedIn, NAV Arbeidsplassen, Arbeidstilsynet, Workindenmark and employer careers are external sources and not scraped or presented as in-app results. Open a source and paste the listing to prepare an application.

Use **Discover Jobs → Import suggestions** to review and save a shortlist of up to 25 items for one career track at a time. Paste a JSON array with `role`, `company`, and `url` (the original HTTPS listing). Optional fields are `location`, `deadline` (YYYY-MM-DD), `description`, `notes`, `contactInfo`, `applicationInstructions`, and boolean `requiresCoverLetter`.

```json
[
  {
    "role": "Illustrator",
    "company": "Example Studio",
    "location": "Remote",
    "url": "https://example.com/jobs/123",
    "notes": "Check the portfolio requirement."
  }
]
```

Saving adds the new listings to the signed-in user's existing tracker under **Job added**, keeping the original listing, deadline, and any private notes. Existing links (ignoring common tracking parameters) are skipped, not updated. This does not fetch advert text, invoke AI, send email, or submit applications. To add a single lead by hand, open **New Application → Job details, URL or save only → Save without analysis**. Do not commit personal shortlists into the repository.


## Data protection

- User documents are private by default.
- Firestore and Storage rules restrict records to their owner.
- AI functions require both authentication and the server-controlled `aiEnabled` permission (or an `aiAccess` custom claim), preventing arbitrary registered accounts from using the shared OpenAI key.
- AI calls happen only after an explicit extraction or generation action.
- Account deletion recursively removes Firestore data, uploaded files, and the Firebase Authentication account.
- Data export creates a portable JSON download.

Before making this a public product, add a privacy notice, terms, consent text, retention policy, App Check, rate limits, and an account-deletion grace period.

## Commands

```powershell
npm run dev          # local frontend
npm run build        # type-check and production build
npm test             # unit tests
npm run lint         # lint
npm run firebase:deploy
```
