# Authentication and Roles

## Roles

There are five roles. One person, the **owner**, is set by configuration; everyone else gets a
role from the owner's assignments, and anyone not assigned is a **learner**.

| Role | Label in the studio | Who | Scope |
| --- | --- | --- | --- |
| `owner` | Owner (Admin) | Mostafa. Full control, brand authority, role assignment, `بإشراف مصطفى` sign-off. | `*.mostafaelsheikh.com` |
| `reviewer` | Technical Reviewer | Audits technical accuracy and approves human-supervised content. | `studio.learn.mostafaelsheikh.com` |
| `author` | Course Author | Writes lessons and concepts, tunes blueprints, exports kits. | `studio.learn.mostafaelsheikh.com` |
| `ai_pipeline` | AI Pipeline Agent | Automated drafting, always labelled `مولّد بالذكاء الاصطناعي`. | `api.learn.mostafaelsheikh.com` |
| `learner` | Learner | Studies: readings, videos, quizzes, code problems, project submissions. | `learn.mostafaelsheikh.com` |

The owner role can never be assigned; it comes only from the configured owner email.

## Permissions

The same table is defined in `frontend/src/lib/auth.ts` (UI), `backend/app/core/auth.py`
(FastAPI) and, as rules per collection, `firebase/firestore.rules`. Change all three together.

| Permission | Allows | Owner | Reviewer | Author | AI pipeline | Learner |
| --- | --- | :---: | :---: | :---: | :---: | :---: |
| `course:read` | Read courses and concepts | Yes | Yes | Yes | Yes | Yes |
| `course:write` | Author and edit courses, lessons and concepts | Yes | Yes | Yes | Yes | No |
| `concept:submit` | Submit quizzes, code and projects | Yes | Yes | Yes | No | Yes |
| `blueprint:read` | Read blueprint presets | Yes | Yes | Yes | Yes | No |
| `blueprint:write` | Fine-tune blueprint parameters | Yes | No | Yes | No | No |
| `preset:manage` | Save, clone, import and delete presets | Yes | No | Yes | No | No |
| `avatar:manage` | Create, edit, clone and delete avatars; upload portraits | Yes | No | No | No | No |
| `voice:manage` | Add and remove versions of the owner's own voice in the voice library (metadata and consent only) | Yes | No | No | No | No |
| `media:manage` | Add and edit media bin and library items (metadata only; files stay on the device). The AI pipeline's items are always AI-generated. Deleting needs `preset:manage`. See [Media Bin and Asset Library](Media-Library.md). | Yes | No | Yes | Yes | No |
| `bundle:export` | Download AI Video Generator Kits | Yes | Yes | Yes | Yes | No |
| `social:publish` | Use the Publish tab: connect social accounts, publish, schedule, edit and delete posts ([Social Publishing](Social-Publishing.md)). Nothing of it is stored in Firestore or FastAPI, so no rule covers it. | Yes | No | No | No | No |
| `governance:approve_human` | Approve `بإشراف مصطفى` | Yes | Yes | No | No | No |
| `governance:assign_ai` | Label content `مولّد بالذكاء الاصطناعي` | Yes | Yes | Yes | Yes | No |
| `admin:manage_roles` | Manage roles and subdomain settings | Yes | No | No | No | No |

The **Auth & RBAC** tab shows this matrix live from the code.

## Sign-in modes

The front end reads `NEXT_PUBLIC_AUTH_MODE` at build time and decides the mode in the browser
(`frontend/src/lib/session/authMode.ts`), because the demo allowlist depends on the host name.
`useStudioSession.ts` then provides the signed-in user and the matching storage repository.

```mermaid
flowchart LR
  A[NEXT_PUBLIC_AUTH_MODE] -->|firebase| F[Firebase Auth + Firestore<br/>Option A]
  A -->|oidc| O[Google Identity Services + FastAPI cookie<br/>Option B]
  A -->|empty or demo| D{Demo allowed<br/>on this host?}
  D -->|yes| DM[Demo role switcher<br/>localStorage or API]
  D -->|no| X[Sign-in disabled<br/>with a reason]
```

### Demo (`demo` or empty)

Five built-in users and a role switcher, with data in `localStorage` (or the FastAPI back end
when `NEXT_PUBLIC_STORAGE_MODE=api`). It starts as the owner.

- Always available in `next dev`.
- A production build refuses it, unless `NEXT_PUBLIC_ALLOW_DEMO_AUTH=1` **and** the page's
  host is listed in `NEXT_PUBLIC_DEMO_AUTH_HOSTS` (for example a preview deployment).
- `learn.mostafaelsheikh.com` and `studio.learn.mostafaelsheikh.com` refuse it even then.
- An unknown `NEXT_PUBLIC_AUTH_MODE` value disables sign-in and says why.

### Firebase (`firebase`): Option A, the chosen path

Google sign-in through Firebase Auth, set up the same way as the `mostafaelsheikh.com` admin:

- Public web config from the `NEXT_PUBLIC_FIREBASE_*` variables.
- One owner: the account whose email equals `NEXT_PUBLIC_OWNER_EMAIL` (and the `OWNER_EMAIL`
  baked into the deployed Firestore rules).
- Only verified emails get a role. An unverified email shows an "unverified" state.
- Staff roles are documents `studio_roles/{email}` with `{ role }`, written only by the owner
  from **Auth & RBAC > Studio roles**. Users can read their own assignment.
- Roles are read on sign-in; the page reloads its data when the user or role changes.
- Firebase emulators can be used, but only on `localhost` and `127.0.0.1`.

The SDK is loaded only in this mode. Sign-in uses a popup, which is why the site sends
`Cross-Origin-Opener-Policy: same-origin-allow-popups` (see [Deployment](Deployment.md)).

In the [Mac App](Mac-App.md#sign-in), Google refuses sign-in inside the app window, so the app
opens Google's page in the system browser, receives the Google ID token on a one-time
`127.0.0.1` loopback address (OAuth 2.0 with PKCE), and the page signs in with
`signInWithCredential`. Roles and rules are the same. The Mac app supports this mode only.

### OIDC (`oidc`): Option B, the fallback

1. Google Identity Services gives the browser a Google ID token for `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.
2. The browser posts it to `POST /api/auth/session`. FastAPI verifies the signature, audience,
   issuer and expiry against Google's keys, and requires a verified email.
3. FastAPI sets an HMAC-SHA256 signed, HTTP-only cookie `ls_session`
   (`Domain=.mostafaelsheikh.com; Secure; SameSite=Lax`, 8 hours by default) holding the email,
   name and expiry. There is no server-side session state.
4. Every request reads the cookie and looks the role up again from `OWNER_EMAIL` and
   `ROLE_ASSIGNMENTS`, so a changed assignment applies without a new sign-in.
5. Because every `*.mostafaelsheikh.com` page sends that cookie, any write (anything but GET,
   HEAD, OPTIONS) must carry an `Origin` listed in `CORS_ORIGINS`, or it is refused with 403.
6. `DELETE /api/auth/session` signs out.

### FastAPI `dev_header`

For local work, the back end can read `X-Studio-Role` and `X-Studio-Email` headers instead of a
cookie. A request without them is anonymous (401), never the owner. The server refuses to
start with `AUTH_MODE=dev_header` when `APP_ENV=production`.

## Where each check lives

| Layer | File | What it does |
| --- | --- | --- |
| UI | `frontend/src/lib/auth.ts` | `hasPermission(role, permission)` enables and disables controls. |
| Session | `frontend/src/lib/session/roles.ts` | `roleForAccount`: verified email required; owner by email; assigned role; else learner. |
| Firestore | `firebase/firestore.rules` | Per-collection rules with the same roles. See [Data and Storage](Data-and-Storage.md#firestore-rules). |
| FastAPI | `backend/app/core/auth.py` | `require_permission(...)` dependency on every route. |

Review comments, links and verdicts have their own access table, built on these roles: see
[Review and Collaboration](Review-and-Collaboration.md#who-can-do-what).

The UI check is a convenience. The real boundary is the Firestore rules (Option A) or the
FastAPI dependencies (Option B).
