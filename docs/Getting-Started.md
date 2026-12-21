# Getting Started

This page takes you from a fresh clone to a running studio. The front end works on its own
with demo sign-in and browser storage, so the first section is all most work needs.

## Prerequisites

| Tool | Version | Needed for |
| --- | --- | --- |
| Node.js | 22 | The front end, and the Firebase tooling |
| npm | the one that ships with Node 22 | Installing packages (lockfiles are committed) |
| Python | 3.12 | The optional FastAPI back end |
| Java | 21 (any JDK that runs the Firebase emulators) | Firestore rules tests and local Firebase |

## 1. Run the front end (no back end needed)

```bash
cd frontend
cp .env.example .env.local
npm ci
npm run dev
```

Open `http://localhost:3000`.

With `NEXT_PUBLIC_AUTH_MODE` left empty, `next dev` signs you in as the demo **Owner** and keeps
all data in this browser's `localStorage`. The studio starts with:

- two blueprint presets: **Mostafa Master — Technical Lead (Dual Theme)** and
  **AI Draft — Solution Architect (Dark Studio)**;
- one course, **Designing Reliable Payment APIs** (`تصميم خدمات المدفوعات الموثوقة`), with the
  pilot lesson **"إزاي نمنع تكرار عملية الدفع؟"** (How do we prevent duplicate payments?) and a
  capstone project lesson.

### Try every role

Use the role switcher at the top right to become `Owner`, `Reviewer`, `Author`, `AI Pipeline`
or `Learner`. The tabs, buttons and editors change with the role's permissions (see
[Authentication and Roles](Authentication-and-Roles.md)). Things worth trying:

- As **Author**, edit the human-supervised pilot lesson and save it. It drops back to
  `مولّد بالذكاء الاصطناعي` until an owner or reviewer approves it again
  ([Content Governance](Content-Governance.md)).
- As **Learner**, open the code problems in the pilot lesson and run them. The Python one
  downloads Pyodide on first run ([Code Evaluation](Code-Evaluation.md)).
- In the **Stage Canvas** tab, change any parameter in the **Parameters** panel and click **Download AI Video Generator Kit
  (.zip)** ([Video Generator Kit](Video-Generator-Kit.md)).

To start over, open **Auth & RBAC** and click **Reset Local Prototype Data**, which restores
the seeded presets and course and clears submissions (demo mode only).

## 2. Run the FastAPI back end (optional)

The back end is the Option B fallback and an alternative store for demo mode. It keeps data
in memory, so a restart clears it.

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt pytest httpx
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

`http://localhost:8000/health` should answer `{"status":"ok", ...}`, and the interactive API
docs are at `http://localhost:8000/docs`.

To make the demo studio store presets, courses and submissions through the API, set these in
`frontend/.env.local` and restart `npm run dev`:

```bash
NEXT_PUBLIC_STORAGE_MODE=api
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

The demo user's role and email then travel as `X-Studio-Role` and `X-Studio-Email` headers,
which the back end accepts only with `AUTH_MODE=dev_header` and never when `APP_ENV=production`.

## 3. Run against local Firebase (optional)

This exercises Option A (Firebase Auth and Firestore) without a real Firebase project.

```bash
cd firebase
npm ci
OWNER_EMAIL=you@example.com npm run emulators
```

`npm run emulators` fills the owner email into a temporary copy of `firestore.rules` and starts
the Auth emulator on port 9099 and Firestore on 8080, under the project id
`demo-learn-studio`. Then set in `frontend/.env.local`:

```bash
NEXT_PUBLIC_AUTH_MODE=firebase
NEXT_PUBLIC_FIREBASE_USE_EMULATORS=1
NEXT_PUBLIC_FIREBASE_API_KEY=demo-key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-learn-studio.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-learn-studio
NEXT_PUBLIC_FIREBASE_APP_ID=demo-app
NEXT_PUBLIC_OWNER_EMAIL=you@example.com
```

Restart `npm run dev` and choose **Sign in with Google**. The Auth emulator shows its own
account picker; add an account with the owner email to sign in as the owner, or any other
email to sign in as a learner. The emulators work only on `localhost` and `127.0.0.1`; the
app refuses them on any other host.

## 4. Read the docs in the studio

As the demo owner in `npm run dev`, open `http://localhost:3000/docs` (or the **Docs** button in
the top bar). In development the pages are read straight from `docs/`, so your edits show on
reload. In production they come from Firestore, for the owner only
([Documentation](Documentation.md#the-docs-in-the-studio)).

## 5. Run the checks

```bash
cd frontend && npm run typecheck && npm run lint && npm test && npm run build
cd backend && pytest
cd firebase && npm run test:rules && npm run test:app
python3 scripts/docs/blueprint_reference.py --check
```

[Testing](Testing.md) explains what each suite covers.

## Next steps

- [Studio Guide](Studio-Guide.md) for a tour of the screens.
- [Configuration](Configuration.md) for every environment variable.
- [Contributing](Contributing.md) before you open a pull request.
