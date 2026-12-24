# Backend API

The FastAPI service in `backend/` is **optional**. Option A (Firebase) needs no server at all.
The back end is the Option B fallback (Google OIDC with a cookie), an alternative demo store,
and the server-side kit builder.

- Python 3.12, FastAPI 0.115, Pydantic 2, `pydantic-settings`, `google-auth`.
- Entry point: `backend/app/main.py` (`uvicorn app.main:app`).
- Interactive docs: `/docs` (Swagger UI) and `/redoc` on a running server.
- Storage is in memory for now (see [Data and Storage](Data-and-Storage.md#fastapi-option-b)).

## Layout

```text
backend/
├── app/
│   ├── main.py                 App, CORS, routers, /health
│   ├── core/config.py          Settings from the environment, validated at startup
│   ├── core/auth.py            Roles, permissions, principal, require_permission
│   ├── core/session.py         HMAC-signed session cookies
│   ├── models/blueprint.py     BlueprintPresetModel
│   ├── models/course.py        CourseModel, ProjectSubmissionModel, CodeEvalRequest
│   ├── routers/                auth, presets, courses, bundles, evaluator
│   └── services/bundle_builder.py   The Python Video Generator Kit builder
├── tests/                      pytest suites
├── requirements.txt
├── .env.example
└── Dockerfile                  Build from the repository root
```

## Authentication

Every route except `/health`, `/api/auth/session` and `/api/auth/me` depends on
`require_permission(<permission>)`. The caller is identified by:

- `AUTH_MODE=google_oidc`: the `ls_session` cookie. Writes also need an allowed `Origin`.
- `AUTH_MODE=dev_header`: the `X-Studio-Role` and `X-Studio-Email` headers (development only).

Errors: **401** when the caller is not signed in, **403** when the role lacks the permission or
the origin is not allowed (the body says which permission is missing), **422** for invalid
input or a governance rule (see [Content Governance](Content-Governance.md#fastapi-option-b)).

## Endpoints

### Health

| Method and path | Permission | Response |
| --- | --- | --- |
| `GET /health` | none | `{"status": "ok", "service": "learn-studio-api"}` |

### Auth (`/api/auth`)

| Method and path | Permission | Notes |
| --- | --- | --- |
| `POST /api/auth/session` | none; `google_oidc` only (404 otherwise) | Body `{ "credential": "<Google ID token>" }`. Origin must be in `CORS_ORIGINS`. Verifies the token, requires a verified email, sets the session cookie, returns `{ "user": StudioUser }`. |
| `DELETE /api/auth/session` | none; `google_oidc` only | Clears the cookie. Returns `{ "ok": true }`. |
| `GET /api/auth/me` | none | `{ "user": StudioUser, "authMode": ... }` when signed in, `{ "user": null }` otherwise. |

`StudioUser` is `{ id, name, email, role, avatarInitials, subdomainScope }`.

### Presets (`/api/presets`)

| Method and path | Permission | Notes |
| --- | --- | --- |
| `GET /api/presets` | `blueprint:read` | All presets. |
| `POST /api/presets` | `preset:manage` | Body: a preset. Creates or replaces by `id`. Returns all presets. |
| `DELETE /api/presets/{preset_id}` | `preset:manage` | Returns all presets. |
| `POST /api/presets/reset` | `admin:manage_roles` | Clears the in-memory presets. Returns `{"status": "cleared"}`. |

### Avatars (`/api/avatars`)

Custom avatars only; the kit originals live in the front end. Validated by
`app/models/avatar.py` with the same rules as `firestore.rules`.

| Method and path | Permission | Notes |
| --- | --- | --- |
| `GET /api/avatars` | `blueprint:read` | Custom avatars, newest first. |
| `POST /api/avatars` | `avatar:manage` | Body: an avatar. 422 for a `kit-` id, `locked: true`, blue or purple wardrobe without `palette: "neon"`, an `imageUrl` outside `/brand-kit/derived/presenters/`, out-of-range framing, or a portrait that is not a PNG, JPEG or WebP data URL. Returns all custom avatars. |
| `DELETE /api/avatars/{avatar_id}` | `avatar:manage` | Returns all custom avatars. |
| `GET`, `POST /api/private-avatars`, `DELETE /api/private-avatars/{avatar_id}` | `avatar:manage` | The owner's [private avatars](Private-Avatars.md), reads included. `POST` takes a list. Presets and kits that name one get 422. |

An avatar may carry a `persona` (`app/models/persona.py`): out-of-range pace, English share,
pitch or gesture intensity, more than 10 examples or 20 phrases, or an unknown dialogue role
return 422. So does a motion style (`persona.delivery.motion`) with an unknown preset, blinks
outside 6 to 30 a minute, a value outside 0 to 1 or a note over 200 characters, and a
`persona.delivery.visibleParts` other than `face`, `face-hands`, `upper-body` or `full-body`.

### Voice library (`/api/voice-models`)

Versions of the owner's own voice ([Avatar Persona](Avatar-Persona.md#voice-library)). Metadata
and consent only; the model files are never sent.

| Route | Permission | Notes |
| --- | --- | --- |
| `GET /api/voice-models` | `voice:manage` | Voice versions, newest first. Owner only. |
| `POST /api/voice-models` | `voice:manage` | Body: a voice version. 422 without `consent.ownVoice: true`, with an engine other than `rvc-applio`, a model file that is not `.pth`, a hash that is not 64 hex characters, or a preview clip that is not a WAV data URL of at most 10 seconds. |
| `DELETE /api/voice-models/{voice_id}` | `voice:manage` | Returns all voice versions. |

### Media bin (`/api/media`)

Media bin and library records; the files stay on the user's device. See
[Media Bin and Asset Library](Media-Library.md).

| Endpoint | Permission | Notes |
| --- | --- | --- |
| `GET /api/media` | `blueprint:read` | All records, newest first. |
| `POST /api/media` | `media:manage` | Body: a media item. 422 for a file not keyed by its SHA-256, a type that does not match the kind, a title without its text or with a file, an item outside any project that is not in the library, music or sound without a CC0, CC BY or Pixabay licence and an `https` source page, CC BY without author and credit line, or an AI image not labelled AI-generated. Items saved by the AI pipeline are stored as AI-generated. |
| `DELETE /api/media/{item_id}` | `preset:manage` | Returns all records. |

### Fonts (`/api/fonts`)

Fonts added to the library; brand and catalog fonts live in the front end. Validated by
`app/models/font.py` with the same rules as `firestore.rules`.

| Endpoint | Permission | Notes |
| --- | --- | --- |
| `GET /api/fonts` | `blueprint:read` | Added fonts, by family name. |
| `POST /api/fonts` | `preset:manage` | Body: a font. 422 for a `brand-` or `catalog-` id, `locked: true`, an unsafe family name, a link that is not `https` or not a font file or allowed font stylesheet, or an upload that is not a font data URL. Returns all added fonts. |
| `DELETE /api/fonts/{font_id}` | `preset:manage` | Returns all added fonts. |

Presets keep their optional `avatars`, `stageLayout` and `typography` objects; empty ones are left out.

### Courses (`/api/courses`)

| Method and path | Permission | Notes |
| --- | --- | --- |
| `GET /api/courses` | `course:read` | All courses. |
| `POST /api/courses` | `course:write` | Body: a course. Each lesson passes `check_lesson_governance` against the stored copy. Returns all courses. |
| `GET /api/courses/submissions` | `course:read` | Owner, reviewer and author see all; others see their own. |
| `POST /api/courses/submissions` | `concept:submit` | Body: a submission. `learnerEmail` is replaced with the caller's email and `status` with `submitted`. Returns the caller's visible submissions. |

### Bundles (`/api/bundles`)

| Method and path | Permission | Notes |
| --- | --- | --- |
| `POST /api/bundles/compile` | `bundle:export` | Body `{ preset, lesson?, treatments? }`. Returns the kit as `application/zip`, named `<preset-slug>_<lesson-slug or kit>_v<version>[_treatments].zip`. Same bytes as the browser builder. |

### Evaluator (`/api/evaluator`)

| Method and path | Permission | Notes |
| --- | --- | --- |
| `POST /api/evaluator/evaluate` | `concept:submit` | Body `{ language, code, criteria }` (language up to 32 characters, code up to 100,000, up to 100 criteria). Grades regex criteria; executable ones are reported as needing the Phase 3 sandbox. Hidden criteria are redacted for learners. Returns `{ passedAll, scorePercent, results }`. |

## Configuration

Settings are read from the environment or `backend/.env` (`app/core/config.py`) and checked by
`validate_settings` at startup, which refuses to start when:

- `AUTH_MODE` is not `dev_header` or `google_oidc`;
- `AUTH_MODE=dev_header` with `APP_ENV=production`;
- `AUTH_MODE=google_oidc` without a `SESSION_SECRET` of at least 32 characters, or without
  `GOOGLE_CLIENT_ID` and `OWNER_EMAIL`.

Every variable is listed on [Configuration](Configuration.md#back-end-fastapi).

## Running in a container

```bash
docker build -f backend/Dockerfile -t learn-studio-api .
docker run -p 8000:8000 --env-file backend/.env learn-studio-api
```

Build from the repository root: the image copies `shared/` and `frontend/public/brand-kit/`,
which the kit builder reads (`SHARED_DIR` and `BRAND_KIT_DIR` point at them).
