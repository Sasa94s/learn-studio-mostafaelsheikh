# Deployment

The studio front end is a fully static Next.js app: every page is prerendered and all data
loads in the browser. It deploys as plain files, so Cloudflare Pages' free tier is enough.
Vercel works the same way with the same variables.

## 1. Firebase (Option A: sign-in and storage)

Use a **separate Firebase project** from mostafaelsheikh.com. A project has one set of
Firestore rules, so sharing the portfolio's project would let one deploy overwrite the other.
The Spark (free) plan is enough.

1. Create the project, then **Authentication > Sign-in method > Google**: enable it.
2. **Authentication > Settings > Authorized domains**: add `studio.learn.mostafaelsheikh.com`
   and `learn.mostafaelsheikh.com` (and the Pages preview domain if you use previews).
3. **Firestore Database**: create it in production mode.
4. **Project settings > Your apps > Web app**: copy the config into the `NEXT_PUBLIC_FIREBASE_*`
   variables below.
5. Deploy the rules with your owner email filled in:

   ```bash
   cd firebase && npm ci
   npx firebase login
   OWNER_EMAIL=you@example.com FIREBASE_PROJECT=<project-id> npm run deploy:rules
   ```

6. Sign in to the studio as the owner and assign staff roles under **Auth & RBAC**.
   Everyone else who signs in is a learner.

Test the rules locally (needs Java): `cd firebase && npm run test:rules` and `npm run test:app`.

## 2. Cloudflare Pages (front end)

Create a Pages project connected to the GitHub repo:

| Setting | Value |
| --- | --- |
| Root directory | `/` (the build reads `shared/` next to `frontend/`) |
| Build command | `cd frontend && npm ci && npm run build:static` |
| Build output directory | `frontend/out` |
| Environment variable `NODE_VERSION` | `22` |

Add the custom domains `studio.learn.mostafaelsheikh.com` and `learn.mostafaelsheikh.com`.
`frontend/public/_headers` sets the security headers, including the
`Cross-Origin-Opener-Policy: same-origin-allow-popups` that Google sign-in popups need.

### Production variables (Option A)

All of these are public and inlined at build time. None is a secret.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_AUTH_MODE` | `firebase` |
| `NEXT_PUBLIC_OWNER_EMAIL` | the owner's Google email (same as `OWNER_EMAIL` for the rules) |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | from the Firebase web app config |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `<project-id>.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `<project-id>` |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | from the config |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | from the config |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | from the config |
| `NEXT_PUBLIC_APP_DOMAIN` | `studio.learn.mostafaelsheikh.com` |
| `NEXT_PUBLIC_PYODIDE_INDEX_URL` | optional; defaults to jsDelivr's pinned Pyodide 314.0.8 |

Never set `NEXT_PUBLIC_FIREBASE_USE_EMULATORS` or `NEXT_PUBLIC_ALLOW_DEMO_AUTH` in production.

### Preview deployments with demo sign-in (optional)

To let a preview build use the demo role switcher, set both
`NEXT_PUBLIC_ALLOW_DEMO_AUTH=1` and `NEXT_PUBLIC_DEMO_AUTH_HOSTS=<preview host>` for the
preview environment only. The app refuses demo sign-in on the two real domains regardless.

## 3. FastAPI (Option B fallback)

Only needed if Option A is replaced. It needs a container host (the `backend/Dockerfile`
builds from the repo root), which is outside Cloudflare's free tier, and it still stores
data in memory until the PostgreSQL repository lands.

Front end: `NEXT_PUBLIC_AUTH_MODE=oidc`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `NEXT_PUBLIC_API_BASE_URL`.

Backend (`backend/.env.example`):

| Variable | Notes |
| --- | --- |
| `APP_ENV` | `production` (refuses `AUTH_MODE=dev_header`) |
| `AUTH_MODE` | `google_oidc` |
| `GOOGLE_CLIENT_ID` | OAuth web client id; ID tokens must be issued for it |
| `OWNER_EMAIL` | the owner's Google email |
| `SESSION_SECRET` | **secret**, 32+ random characters |
| `ROLE_ASSIGNMENTS` | JSON of email to `reviewer`/`author`/`ai_pipeline`/`learner` |
| `CORS_ORIGINS` | the studio and learner origins; writes from any other origin are refused |
| `COOKIE_DOMAIN` | `.mostafaelsheikh.com` |
