# Cloud Storage (Save in cloud)

Recordings and other project media stay **on the user's device** by default (the Mac app's
disk, or the browser's private storage on the web). **Save in cloud** lets each user link their
own cloud storage and keep copies of media there:

| Provider | How it signs in | Where files go | Access the studio gets |
| --- | --- | --- | --- |
| OneDrive (personal, work or school) | Microsoft sign-in (OAuth, PKCE) | `Apps/Learn Studio/media/` | `Files.ReadWrite.AppFolder`: only its own app folder |
| Google Drive | Google sign-in (OAuth) | `Learn Studio/` folder the app creates | `drive.file`: only files the app made |
| Dropbox | Dropbox sign-in (OAuth, PKCE) | `Apps/Learn Studio/media/` | App folder only |
| Any S3-compatible store (Amazon S3, Cloudflare R2, Backblaze B2, Wasabi, MinIO…) | Access key and secret the user types | `<bucket>/<prefix>media/` | What the key allows |
| Any WebDAV server (Nextcloud, ownCloud, pCloud, Box, a NAS…) | User name and app password | `<folder>/Learn Studio/media/` | What the account allows |

S3 and WebDAV are how "any other cloud" is covered: nearly every storage service speaks one of
the two.

A linked Dropbox or S3 store can also lend files to Instagram and Threads while a post goes out ([Instagram](Social-Instagram.md#connect)).

## How it works

- **A cloud copy is another location of the same file.** Timeline clips point at a file with
  `LocalMediaRef { mediaId, sha256, durationMs, mimeType }` ([Timeline](https://github.com/Sasa94s/learn-studio-mostafaelsheikh/blob/main/docs/Timeline.md)
  once it merges). Saving to the cloud never changes that reference or makes a new media id. It
  adds a `CloudMediaLocation` (provider, connection, remote id and path, size, time) to an index
  keyed by SHA-256.
- **Files are named by their SHA-256** (`<sha256>.mp4`). Saving the same file twice replaces it
  or keeps the copy that is there, so nothing is duplicated.
- **Hashes are checked both ways.** Before an upload the file's SHA-256 must match the
  reference; after a download the copy is refused unless its SHA-256 matches. S3 uploads are
  signed with that hash too.
- **Everything goes straight from the device to the provider.** No server of ours sees a file,
  a token or a key.
- **Large files** go up in 10 MiB pieces: OneDrive upload sessions (over 4 MiB), Google Drive
  resumable uploads (over 5 MiB), Dropbox upload sessions (over 150 MB). S3 uses one signed PUT
  (up to 5 GB).

## Where sign-ins and keys are kept

Connections never go to Firestore or FastAPI.

| Where the studio runs | Kept in |
| --- | --- |
| Mac app | `cloud-secrets.json` in the app's user data folder, each value encrypted with Electron `safeStorage` (a key in the macOS keychain). |
| Website | This browser's `localStorage`, key `me_learn_studio_cloud_connections_v1`. |

The list of cloud copies (no secrets) is in `localStorage`, key
`me_learn_studio_media_locations_v1`. Both are per device: on a second device, link the cloud
again.

**Unlink** removes the connection and its list of copies from the device. The files stay in the
user's cloud.

## Sign-in flows

| | Website | Mac app |
| --- | --- | --- |
| OneDrive | Popup, authorization code with PKCE, token exchange from the browser (SPA client). Refresh tokens. | System browser, loopback `http://localhost:53682/cloud/callback`, PKCE; exchange and refresh in the main process. |
| Google Drive | Popup, token flow (Google's web clients need a secret for the code flow). One-hour token, no refresh: link again after an hour. | System browser, loopback, PKCE, with the app's Google **desktop** client (the same one as Google sign-in). Refresh tokens. |
| Dropbox | Popup, authorization code with PKCE, offline access. Refresh tokens. | System browser, loopback (fixed port, because Dropbox wants the exact redirect URI), PKCE. |

The website's popup returns to `/cloud/callback`, a static page that hands the answer to the
studio tab (`BroadcastChannel` and `postMessage`, same origin only) and closes. The state value
is checked on every answer.

## Using it

1. On the **Stage Canvas**, open **Window → Cloud storage**.
2. The first time, open **Settings** in the panel: turn on the connectors you want and paste the
   client id of each OAuth app you registered (below). Save.
3. Under **Link a cloud**, pick OneDrive, Google Drive or Dropbox and sign in, or fill in the S3
   or WebDAV form. The studio checks the connection before it saves it.
4. Under **Save in cloud**, pick a linked cloud and a file. The studio hashes it, uploads it and
   lists the copy.
5. **Download** fetches a copy and checks its SHA-256. **Delete** removes the cloud copy only.

When the media bin and recording land ([Camtasia Parity](https://github.com/Sasa94s/learn-studio-mostafaelsheikh/blob/main/docs/Camtasia-Parity.md),
groups F and N), their files get the same **Save in cloud** and **Open from cloud** actions
through `saveInCloud` and `openFromCloud` in `frontend/src/lib/cloud/cloudStorage.ts`.

## Connector settings

**Cloud storage → Settings** is where connectors are configured, in the app, with no rebuild:

| Setting | What it does |
| --- | --- |
| A switch per connector | Shows or hides OneDrive, Google Drive, Dropbox, S3-compatible and WebDAV under **Link a cloud**. All are on by default. |
| Client id per OAuth provider | The OneDrive application (client) id, the Google **web** client id, the Dropbox app key. Empty uses the build setting (`NEXT_PUBLIC_*`, [Configuration](Configuration.md)), if any. |
| Google desktop client id and secret (Mac app only) | Used for Google Drive when the Mac app was built without `LEARN_STUDIO_GOOGLE_CLIENT_ID`. Google treats a desktop client's secret as non-confidential. |

The panel shows the redirect URIs to register. Settings are kept on this device, in the same
place as the connections (macOS keychain in the Mac app, `localStorage` key
`me_learn_studio_cloud_settings_v1` on the website). Values are checked on save and on load: a
client id with characters OAuth ids never use is refused.

## Setting up the providers (owner, once)

Each OAuth provider needs an app registered under Mostafa's account. Client ids are public;
paste them in **Cloud storage → Settings** (or set them as build settings). No secret goes in
the repository.

Redirect URIs to register:

- Website: `https://studio.learn.mostafaelsheikh.com/cloud/callback`, and
  `http://localhost:3100/cloud/callback` for the local preview.
- Mac app: `http://localhost:53682/cloud/callback`.

### OneDrive (Microsoft Entra)

1. [Entra admin center](https://entra.microsoft.com) → **App registrations** → **New
   registration**. Name `Learn Studio`. Supported accounts: **any organizational directory and
   personal Microsoft accounts**.
2. **Authentication** → add platform **Single-page application** with the two website URIs, and
   platform **Mobile and desktop applications** with `http://localhost` (Entra ignores the port
   for localhost).
3. **API permissions** → Microsoft Graph, delegated: `Files.ReadWrite.AppFolder`, `User.Read`,
   `offline_access`. No secret.
4. Paste the **Application (client) ID** in Settings (or `NEXT_PUBLIC_ONEDRIVE_CLIENT_ID`).

### Google Drive (Google Cloud)

1. In the studio's Google Cloud project, enable the **Google Drive API**.
2. **OAuth consent screen**: add the scope `.../auth/drive.file` (a non-sensitive scope, so no
   Google verification is needed for it).
3. **Credentials** → OAuth client, type **Web application**: authorized JavaScript origins
   `https://studio.learn.mostafaelsheikh.com` and `http://localhost:3100`, redirect URIs the two
   website URIs. Paste its client id in Settings (or `NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID`).
4. The Mac app uses its **Desktop app** client: the built-in one (`LEARN_STUDIO_GOOGLE_CLIENT_ID`
   and `LEARN_STUDIO_GOOGLE_CLIENT_SECRET`, see [Mac App](Mac-App.md)), or one pasted in
   Settings. Add the Drive scope to the consent screen.

### Dropbox

1. [Dropbox App Console](https://www.dropbox.com/developers/apps) → **Create app** → **Scoped
   access** → **App folder** → name `Learn Studio`.
2. **Permissions**: `files.content.read`, `files.content.write`, `account_info.read`.
3. **Settings** → **OAuth 2** → redirect URIs: the two website URIs and
   `http://localhost:53682/cloud/callback`. Allow **PKCE** (public clients). No secret is used.
4. Paste the **App key** in Settings (or `NEXT_PUBLIC_DROPBOX_APP_KEY`). While the app is in development,
   up to 500 users can link it; apply for production status before others use it.

A provider with no client id shows its button greyed out until its id is set.

### S3-compatible and WebDAV (each user)

Nothing to register. The bucket or server must allow the studio's origin through **CORS**
(the Mac app's origin is `app://studio`, the preview's `http://localhost:3100`):

```json
[
  {
    "AllowedOrigins": ["https://studio.learn.mostafaelsheikh.com", "http://localhost:3100", "app://studio"],
    "AllowedMethods": ["GET", "PUT", "HEAD", "DELETE"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Use a key limited to one bucket (R2: an API token with **Object Read & Write** on that bucket).
For WebDAV, use an app password; Nextcloud needs its CORS app or a reverse-proxy rule for
browser access. Plain `http` is allowed only for `localhost`.

## Named files for series

Each connector also has two optional methods, `putNamed` and `getNamed`, that keep one file under a
fixed name in the studio's own folder (OneDrive `Apps/Learn Studio/backups/`, Google Drive's
**Learn Studio** folder, Dropbox `Apps/Learn Studio/backups/`, S3 `<prefix>backups/`, WebDAV
`Learn Studio/backups/`). They back the [series backup](Series.md#backup-to-your-cloud). Save in
cloud's own upload, download and remove do not change. Tested against fetch stand-ins only; see the
series page for the accounts that need a real try.

## Limits

- Files are hashed in memory, so very large files (several GB) need a lot of RAM. Streaming
  hashes come with the media bin.
- Google Drive on the website needs linking again every hour (no refresh token without a
  secret). The Mac app does not.
- The list of cloud copies is per device; syncing it through Firestore (metadata only) is an
  open item in the [Platform Plan](Platform-Plan.md#open-items).

## Code

| Path | What |
| --- | --- |
| `frontend/src/types/cloud.ts` | Connection, location and media reference types. |
| `frontend/src/lib/cloud/providers.ts` | Provider list, OAuth endpoints and scopes, client id settings, file naming. |
| `frontend/src/lib/cloud/oauth.ts` | Popup sign-in, PKCE, token exchange and refresh, Mac app bridge. |
| `frontend/src/lib/cloud/connectors/` | OneDrive (Graph), Google Drive, Dropbox, S3 (SigV4), WebDAV. |
| `frontend/src/lib/cloud/settings.ts` | Connector settings: which connectors are on, client ids set in the app, the Mac app's Google desktop client. |
| `frontend/src/lib/cloud/connectionStore.ts` | Connections on the device (keychain or localStorage), validation. |
| `frontend/src/lib/cloud/mediaLocations.ts` | The SHA-256 → cloud copies index. |
| `frontend/src/lib/cloud/cloudStorage.ts` | `saveInCloud`, `openFromCloud`, `removeFromCloud`, `disconnect`. |
| `frontend/src/components/cloud/CloudStoragePanel.tsx` | The **Cloud storage** panel. |
| `frontend/src/app/cloud/callback/page.tsx` | The website's OAuth return page. |
| `desktop/src/cloudAuth.js`, `desktop/src/secretStore.js` | Mac app loopback sign-in and keychain-encrypted store. |
