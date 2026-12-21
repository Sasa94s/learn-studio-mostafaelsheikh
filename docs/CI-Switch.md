# CI Switch

GitHub Actions in this repository is **off by default** to save Actions billing minutes.
Every job in every workflow carries the same condition:

```yaml
if: vars.CI_ENABLED == 'true' || github.event_name == 'workflow_dispatch'
```

A job that already had an `if:` keeps it, joined with `&&`:

```yaml
if: (vars.CI_ENABLED == 'true' || github.event_name == 'workflow_dispatch') && (<the old condition>)
```

## How it works

- `CI_ENABLED` is a GitHub Actions **variable** (not a secret).
- When it is unset, or set to anything other than `true`, pushes, pull requests and schedules still
  start the workflow, but every job is **skipped**. A skipped job uses no runner and bills no minutes.
- Every workflow also has `workflow_dispatch:` in its `on:` block, so **Actions → (workflow) → Run workflow**
  always runs the jobs, whatever the variable says.
- A skipped job counts as passing for required status checks, so pull requests are not blocked
  while CI is off.

## Turn CI on

For this repository (it belongs to a personal account, so use the repository variable):

```bash
gh variable set CI_ENABLED --body true --repo Sasa94s/learn-studio-mostafaelsheikh
```

If the repository ever moves to an organization, one variable can switch every repository at once:

```bash
gh variable set CI_ENABLED --body true --org <ORG> --visibility all
```

A repository variable wins over an organization variable with the same name.

In the web UI: **Settings → Secrets and variables → Actions → Variables → New repository variable**,
name `CI_ENABLED`, value `true`.

## Turn CI off

```bash
gh variable delete CI_ENABLED --repo Sasa94s/learn-studio-mostafaelsheikh
# or keep the variable and set it to anything but true:
gh variable set CI_ENABLED --body false --repo Sasa94s/learn-studio-mostafaelsheikh
```

Organization: `gh variable delete CI_ENABLED --org <ORG>`.

## Run one workflow by hand

```bash
gh workflow run <workflow file or name> --ref <branch>
```

or **Actions → (workflow) → Run workflow**.

## Workflows covered

| Workflow | File | Jobs |
| --- | --- | --- |
| Check | `check.yml` | `frontend`, `backend`, `firestore`, `docs` |
| Publish docs | `docs-publish.yml` | `publish` (pushes to `main` that change `docs/`) |
| Mac app | `mac-app.yml` | `build` (by hand only; macOS runner) |

While CI is off, pull requests and pushes to `main` show these jobs as skipped.

## Rule for new workflows

**Any new workflow must carry the same `if:` on each of its jobs, and `workflow_dispatch:` in its `on:` block.**
A job without the condition runs, and bills minutes, even when CI is switched off.
Reusable workflows (`on: workflow_call`) need it on their jobs too, and so do jobs that only
call another workflow with `uses:`.

Check workflow files with [actionlint](https://github.com/rhysd/actionlint) before you push.
