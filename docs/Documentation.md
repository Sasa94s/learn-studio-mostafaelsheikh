# Documentation

How this wiki is organized, kept in sync with the code, and published. The source of truth is
always the Markdown in `docs/`; every published copy is generated from it.

## Where the docs live

| Where | Who can read it | How it gets there |
| --- | --- | --- |
| `docs/` in the repository | Anyone with repository access | Edited in pull requests with the code. |
| **`/docs` in the studio** (`studio.learn.mostafaelsheikh.com/docs`) | The signed-in **owner** only | Published to Firestore with `npm run docs:publish`. |
| GitHub Wiki (optional) | Repository collaborators | `scripts/docs/publish-wiki.sh`. |
| Static site (optional) | Whoever can reach where you host it | `mkdocs build`. |

## Page conventions

- One file per page, flat in `docs/`, named in `Title-Case-With-Hyphens.md`. The home page is
  `README.md` (GitHub shows it when you open the folder; the wiki publisher copies it to
  `Home.md`).
- Link between pages with relative links: `[Deployment](Deployment.md)` or
  `[Firestore rules](Data-and-Storage.md#firestore-rules)`. These work on GitHub, in the
  studio, in the GitHub Wiki (after publishing) and in MkDocs.
- Refer to source files as inline code (`frontend/src/lib/storage.ts`), not links: the
  published copies do not serve the source tree.
- Diagrams use fenced `mermaid` blocks, which GitHub, the studio and MkDocs all draw.
- Write in plain English, in full sentences. Name things the way the UI names them.
- `docs/_Sidebar.md` is the navigation for the studio and the GitHub Wiki; `mkdocs.yml` holds
  the same list for MkDocs. A new page goes into `README.md`, `_Sidebar.md` and `mkdocs.yml`.
- `Blueprint-Parameter-Reference.md` is generated from `shared/blueprint-schema.json`. Never
  edit it by hand; run `python3 scripts/docs/blueprint_reference.py`.
- `docs/production-kit/` holds the pilot lesson assets; it is not part of the wiki navigation.

## Keeping docs in sync

The rule, and the table of which page to update for which change, is on
[Contributing](Contributing.md#keep-the-docs-and-the-plan-in-sync). Automated checks:

| Check | Catches |
| --- | --- |
| `docs.test.ts` (part of `npm test`) | A page missing from `_Sidebar.md`, a sidebar link to a missing page, a broken link between pages, or a link to a heading that does not exist. |
| `python3 scripts/docs/blueprint_reference.py --check` | A parameter reference that no longer matches the schema. |
| `mkdocs build --strict` | Anything MkDocs cannot resolve. |

The **Check** workflow's `docs` job runs the last two, and the `frontend` job runs
`docs.test.ts` (when CI is on, see [CI Switch](CI-Switch.md)). The pull request template asks
the author to confirm the docs, the [Platform Plan](Platform-Plan.md) and the
[Roadmap](Roadmap.md) are updated.

## The docs in the studio

`/docs` is a page of the web app (`frontend/src/app/docs/page.tsx` and
`frontend/src/components/docs/DocsViewer.tsx`). Access, decided by Mostafa on 2026-12-21:

- **Studio domain only.** On `learn.mostafaelsheikh.com` the page sends you to
  `https://studio.learn.mostafaelsheikh.com/docs`, and the studio shows no Docs link there.
- **Owner only.** You must be signed in, and your role must be `owner`. Other roles see a
  message instead.

**Why this is a real lock, not just a hidden page.** The site is a static export, so anything
in its files can be downloaded by anyone. The docs are therefore **not** in the build. The
`/docs` page is an empty shell; after sign-in it reads the pages from the Firestore collection
`docs_pages`, and `firestore.rules` lets only the verified owner read that collection and
nobody write it from a browser. A rules test checks this.

How it renders: Markdown with GitHub-flavored tables and task lists (`marked`), sanitized
(`DOMPurify`), with page links turned into `/docs?p=<Page>#anchor`, headings given GitHub-style
ids, and `mermaid` diagrams drawn after the page loads. Navigation comes from `_Sidebar.md`.
The footer of the navigation shows when the docs were published and from which commit.

In `next dev`, the page reads `docs/` directly (only in development; production builds do not
include it), so you see your edits without publishing.

### Publishing to the studio

Publish after every merge that changes `docs/`:

```bash
cd firebase && npm ci
gcloud auth application-default login          # or GOOGLE_APPLICATION_CREDENTIALS=<key.json>
FIREBASE_PROJECT=<project-id> npm run docs:publish
```

The script uploads every `docs/*.md` to `docs_pages/<page>` with the commit and time, and
removes pages that no longer exist. It uses the Firebase Admin SDK, which needs credentials for
the project (an account with Firestore write access, or a service account key). Add
`--dry-run` to see what would change.

The **Publish docs** workflow (`.github/workflows/docs-publish.yml`) does the same on every push
to `main` that touches `docs/`, when CI is on, using the repository secret
`FIREBASE_SERVICE_ACCOUNT` (a service account key JSON with the Cloud Datastore User role) and
the repository variable `FIREBASE_PROJECT`. It can also be run by hand from the Actions tab.

To try it locally with the emulators:

```bash
cd firebase
OWNER_EMAIL=you@example.com npm run emulators            # terminal 1
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_PROJECT=demo-learn-studio npm run docs:publish   # terminal 2
```

### Optional extra layer: Cloudflare Access

For a second lock in front of the page itself, add a Cloudflare Zero Trust **Access**
application for `studio.learn.mostafaelsheikh.com/docs*` that allows only the owner's email.
Cloudflare then asks for its own sign-in before serving `/docs`. This is not required: the
content is already protected by the Firestore rules.

## Publishing elsewhere

### GitHub Wiki

Enable the wiki in the repository settings and create its first page once in the browser
(GitHub creates the wiki repository on the first save). Then:

```bash
scripts/docs/publish-wiki.sh            # clones the wiki, copies docs/, commits and pushes
```

The script copies every page, renames `README.md` to `Home.md`, rewrites `Page.md` links to the
wiki's `Page` form, and copies `_Sidebar.md` and `_Footer.md`. Pages removed from `docs/` are
removed from the wiki.

### Static site (MkDocs)

```bash
pip install -r docs/requirements.txt
mkdocs serve          # preview at http://127.0.0.1:8000
mkdocs build --strict # writes site/
```

`mkdocs.yml` at the repository root configures the Material theme, the navigation and Mermaid.
Host `site/` anywhere, behind access control if it should stay private.
