# Working on Learn Studio

Read `docs/README.md` first. The documentation wiki in `docs/` is the reference for how the
project works, and `docs/Contributing.md` holds the rules.

## Docs and plan are part of every change

Every implementation or change request updates, in the same change:

- the docs pages it affects (see the table in `docs/Contributing.md`);
- `docs/Platform-Plan.md` when a decision, status, open item or cost changes;
- `docs/Roadmap.md` when roadmap work is finished or created.

A change that leaves the docs or the plan out of date is not finished. When the blueprint
schema changes, run `python3 scripts/docs/blueprint_reference.py`. A new docs page goes into
`docs/README.md`, `docs/_Sidebar.md` and `mkdocs.yml`.

## The full plan in Claude

Mostafa follows the whole studio in one private page: <https://claude.ai/artifact/CVcf6sPFc4aQTn8B23R33j>.
Update it without being asked when work starts, finishes, pauses or gets blocked, when a pull
request opens or merges, and when something new is asked for.

The page draws the `items` collection of its database, one document per work item. Change your
own item only (`db_get` `items/<id>`, then `db_write` `update` with `ifVersion`), never the page:
`state`, `left`, `next` (the first step to resume from cold), `waits` and `waitsFor`, `branch`,
`prs`, `updatedAt`. The fields and allowed values are in the comment at the top of the page's
HTML. If the session has no artifact tools, say in the reply what to change.

## Checks

```bash
cd frontend && npm run typecheck && npm run lint && npm test && npm run build
cd backend && pytest
cd desktop && npm test && npm run test:e2e   # the real Mac app; in a container: xvfb-run -a
cd firebase && npm run test:rules && npm run test:app
python3 scripts/docs/blueprint_reference.py --check && mkdocs build --strict
```

Never repeat a test run whose code did not change: use the result you have, and after a failure run
only what failed. Start the desktop end-to-end tests only through `npm run test:e2e`
(`-- windows` for one file), never `node --test e2e/...`: it shares results and takes turns with
every other copy on the Mac. `--again` is only for a test that passes and fails by turns.

## Never

- Change anything in `frontend/public/brand-kit/original/`, the 12 core tokens or the Role Lens paths.
- Use blue or purple neon in the default Studio theme. Other themes allow it only through the owner's palette setting (an avatar's or preset's `neon` palette).
- Let anyone but owner or reviewer grant `بإشراف مصطفى`, or let the AI pipeline's content be anything but `مولّد بالذكاء الاصطناعي`.
- Add a GitHub Actions job without `if: vars.CI_ENABLED == 'true' || github.event_name == 'workflow_dispatch'`, or a workflow without `workflow_dispatch:`.
- Ship documentation content in the public build: `/docs` reads it from Firestore after owner sign-in.
- Commit secrets or a real owner email in `firebase/firestore.rules`.
- Add co-author or tool attribution lines to commits; Mostafa ElSheikh is the only author.
