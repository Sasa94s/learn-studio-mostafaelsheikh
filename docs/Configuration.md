# Configuration

## Front end (Next.js)

Set these in `frontend/.env.local` for local work, or in the hosting provider's build
settings. Every `NEXT_PUBLIC_*` value is **inlined into the JavaScript at build time and is
public**. None of them is a secret, and a change needs a rebuild.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_AUTH_MODE` | empty (demo) | `firebase` (Option A), `oidc` (Option B), or `demo` / empty. Any other value disables sign-in. |
| `NEXT_PUBLIC_ALLOW_DEMO_AUTH` | empty | `1` lets a production build use demo sign-in, only on the hosts below. |
| `NEXT_PUBLIC_DEMO_AUTH_HOSTS` | empty | Comma-separated host names where a production build may use demo sign-in. The two real domains are always refused. |
| `NEXT_PUBLIC_STORAGE_MODE` | `local` | Demo storage: `local` (this browser) or `api` (FastAPI with `AUTH_MODE=dev_header`). |
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:8000` | FastAPI base URL, for `oidc` and demo `api` storage. |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | empty | Firebase web config. |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | empty | Firebase web config, usually `<project-id>.firebaseapp.com`. |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | empty | Firebase web config. |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | empty | Firebase web config. |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | empty | Firebase web config. |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | empty | Firebase web config. API key, auth domain, project id and app id are required for Firebase mode. |
| `NEXT_PUBLIC_FIREBASE_USE_EMULATORS` | empty | `1` connects to the Auth (9099) and Firestore (8080) emulators on `127.0.0.1`. Local only; refused on other hosts. Never set in a deployed build. |
| `NEXT_PUBLIC_OWNER_EMAIL` | empty | The single owner's Google email. Must match `OWNER_EMAIL` used to deploy the Firestore rules. |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | empty | Option B: Google OAuth web client id. |
| `NEXT_PUBLIC_ONEDRIVE_CLIENT_ID` | empty | Save in cloud: starting value for the OneDrive application (client) id. The id can also be set, or overridden, in the app under **Cloud storage → Settings** ([Cloud Storage](Cloud-Storage.md#connector-settings)). |
| `NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` | empty | Save in cloud: starting value for the Google **web** client id (Drive API, `drive.file`); also settable in the app. The Mac app uses a desktop client instead. |
| `NEXT_PUBLIC_DROPBOX_APP_KEY` | empty | Save in cloud: starting value for the Dropbox App-folder app key (PKCE, no secret); also settable in the app. |
| `NEXT_PUBLIC_PYODIDE_INDEX_URL` | jsDelivr, Pyodide 314.0.8 | Where the Python runner loads Pyodide from. |
| `NEXT_PUBLIC_MEDIAPIPE_WASM_URL` | `/vendor/mediapipe/wasm` (bundled) | Folder of MediaPipe's WebAssembly for AI background removal ([Visual Effects](Visual-Effects.md#background-removal)). Leave empty to stay offline. |
| `NEXT_PUBLIC_MEDIAPIPE_SELFIE_MODEL_URL` | `/vendor/mediapipe/models/selfie_segmenter.tflite` (bundled) | The selfie segmentation model for AI background removal. Leave empty to stay offline. |
| `NEXT_PUBLIC_APP_DOMAIN` | `studio.learn.mostafaelsheikh.com` | Deployment metadata. |
| `NEXT_PUBLIC_PARENT_DOMAIN` | `mostafaelsheikh.com` | Deployment metadata. |

Build-time switches (not `NEXT_PUBLIC_`):

| Variable | Purpose |
| --- | --- |
| `STATIC_EXPORT=1` | Set by `npm run build:static`: writes a static site to `frontend/out/`. |
| `UPDATE_GOLDEN=1` | Set by `npm run test:golden`: rewrites the kit golden fixture. |
| `FIREBASE_EMULATORS=1` | Set by `npm run test:app` in `firebase/`: enables the emulator-backed repository test. |

## Back end (FastAPI)

Set these in `backend/.env` or the container environment. See `backend/.env.example`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_ENV` | `development` | `production` refuses `AUTH_MODE=dev_header`. |
| `AUTH_MODE` | `dev_header` | `dev_header` (role from `X-Studio-*` headers, development only) or `google_oidc` (Option B). |
| `CORS_ORIGINS` | `http://localhost:3000`, both real domains | Comma-separated. Allowed browser origins; with `google_oidc`, writes from any other origin get 403. |
| `COOKIE_DOMAIN` | `.mostafaelsheikh.com` | Domain of the session cookie. Empty means host-only. |
| `OWNER_EMAIL` | empty | The owner's Google email. Required with `google_oidc`. |
| `GOOGLE_CLIENT_ID` | empty | ID tokens must be issued for this client. Required with `google_oidc`. |
| `SESSION_SECRET` | empty | **Secret.** HMAC key for session cookies, at least 32 characters, for example `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Required with `google_oidc`. Never commit it. |
| `SESSION_TTL_SECONDS` | `28800` (8 hours) | Session lifetime. |
| `SESSION_COOKIE_NAME` | `ls_session` | Cookie name. |
| `ROLE_ASSIGNMENTS` | `{}` | JSON object of email to `reviewer`, `author`, `ai_pipeline` or `learner`. Everyone else is a learner. The owner cannot be granted here. |
| `SHARED_DIR` | `<repo>/shared` | Where the blueprint schema is read from. |
| `BRAND_KIT_DIR` | `<repo>/frontend/public/brand-kit` | Where the kit builder reads brand assets. |

## Firebase scripts

| Variable | Used by | Purpose |
| --- | --- | --- |
| `OWNER_EMAIL` | `npm run deploy:rules`, `npm run emulators` | Filled into the rules' `<OWNER_EMAIL>` placeholder (lower-cased). |
| `FIREBASE_PROJECT` | `npm run deploy:rules`, `npm run docs:publish` | The Firebase project id to deploy to. |
| `GOOGLE_APPLICATION_CREDENTIALS` | `npm run docs:publish` | Path to a service account key, when not using `gcloud auth application-default login`. Secret. |
| `FIRESTORE_EMULATOR_HOST` | `npm run docs:publish` | For example `127.0.0.1:8080`, to publish to the local emulator instead. |

## On-device models (`frontend/public/models/`)

The captions panel's Whisper, translation and title models run in the browser or the Mac app
with no network ([Captions and Transcripts](Captions-and-Transcripts.md#on-device-models)).
Their files are not in git: `cd frontend && npm run models:fetch` downloads them once into
`frontend/public/models/` and copies ONNX Runtime's WebAssembly files to
`frontend/public/models/ort/`. Options: `-- --all` also fetches the optional Whisper small,
`-- --device wasm` (or `webgpu`) fetches only one device's files. The list is
`frontend/src/lib/captions/localModels.json`. The studio never downloads models itself.

## Mac app (`desktop/`)

Set these in `desktop/.env` (ignored by git) or the environment. `npm run config` writes them to
`desktop/app-config.json`, which is bundled into the app. The app also reads them from the
environment at launch, which overrides the file. See [Mac App](Mac-App.md).

| Variable | Default | Purpose |
| --- | --- | --- |
| `LEARN_STUDIO_MODE` | `bundled` | `bundled` serves the built-in export at `app://studio/`; `preview` builds and runs **Learn Studio Preview**. |
| `LEARN_STUDIO_DEMO` | empty (`1` in `mac-refresh.sh`) | `1` builds the experimental demo app: role switcher, demo users, data kept on this Mac. Allowed only on the app's own host `studio`; the real domains always refuse demo sign-in. `0` or empty builds the Firebase sign-in app. |
| `LEARN_STUDIO_PREVIEW_URL` | `http://localhost:3100` | What the preview app shows. Must be http or https. |
| `LEARN_STUDIO_GOOGLE_CLIENT_ID` | empty | Google OAuth client of type **Desktop app**, in the Firebase project. Needed for sign-in in the app, and for Google Drive in Save in cloud. |
| `LEARN_STUDIO_GOOGLE_CLIENT_SECRET` | empty | That desktop client's secret. Not confidential to Google, but never committed. |
| `LEARN_STUDIO_X_CLIENT_ID` | empty | Client ID of the X app (Native App, OAuth 2.0), so that users only press **Connect** ([Social Publishing](Social-Publishing.md#connecting-as-a-user)). Not a secret. X charges the app's owner for every user's posts. |
| `LEARN_STUDIO_UPDATE_FEED_URL` | empty (updates off) | Public HTTPS URL of `latest.json`. Ignored by the preview app. |
| `LEARN_STUDIO_RELEASE_BASE_URL` | empty | Used only by the **Mac app** workflow to write the zip's URL into `latest.json`. |

## GitHub Actions

| Variable | Purpose |
| --- | --- |
| `CI_ENABLED` | Repository variable. `true` runs the checks on pushes and pull requests; anything else skips them. See [CI Switch](CI-Switch.md). |
| `FIREBASE_PROJECT` | Repository variable. The project the **Publish docs** workflow publishes to. |
| `NEXT_PUBLIC_*`, `LEARN_STUDIO_GOOGLE_CLIENT_ID`, `LEARN_STUDIO_UPDATE_FEED_URL`, `LEARN_STUDIO_RELEASE_BASE_URL` | Repository variables for the **Mac app** workflow, with the meanings above. |
| `LEARN_STUDIO_GOOGLE_CLIENT_SECRET` | Repository **secret** for the **Mac app** workflow. |
| `FIREBASE_SERVICE_ACCOUNT` | Repository **secret**. Service account key JSON with the Cloud Datastore User role, for **Publish docs**. |
