## What changed

<!-- What this pull request does and why. -->

## How it was checked

<!-- Commands run and their results. CI is off by default: run the Check workflow by hand or paste local results. -->

## Documentation and plan

Docs and the platform plan are part of every change (docs/Contributing.md).

- [ ] The docs pages this change affects are updated in this pull request (see the table in `docs/Contributing.md`), or nothing user-, operator- or developer-facing changed.
- [ ] `docs/Platform-Plan.md` is updated if a decision, status, open item or cost changed.
- [ ] `docs/Roadmap.md` is updated if roadmap work was finished or created.
- [ ] The work item on the plan page in Claude is updated (link in `CLAUDE.md`).
- [ ] If the blueprint schema changed: `python3 scripts/docs/blueprint_reference.py` was run.
- [ ] New pages are in `docs/README.md`, `docs/_Sidebar.md` and `mkdocs.yml`.
- [ ] After merge: publish the docs to the studio (`npm run docs:publish` in `firebase/`, or the Publish docs workflow).

## Brand and governance

- [ ] Nothing under `frontend/public/brand-kit/original/` changed; new assets are in `derived/`.
- [ ] No blue or purple neon; the 12 core tokens and Role Lens paths are untouched.
- [ ] Only owner and reviewer can grant `بإشراف مصطفى`; the AI pipeline stays `مولّد بالذكاء الاصطناعي`.
