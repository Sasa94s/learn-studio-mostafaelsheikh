# Blueprint Studio

A **blueprint preset** describes how every AI video for a lesson should look and sound: the
two presenters, the set, the dialogue style and the companion drone. The Blueprint Studio edits
presets, previews them, and exports them as [Video Generator Kits](Video-Generator-Kit.md).

## One schema for everything

`shared/blueprint-schema.json` is the single source of truth for the 5 domains. It lists every
field with its label, input kind, range or options, unit, guardrail and contrast rules, grouped
the way the editor shows them. It is read by:

- the parameter inspector (`frontend/src/components/blueprint/SchemaField.tsx`), which renders
  every field from it;
- the guardrail engine (`frontend/src/lib/blueprint/schema.ts`);
- both kit builders, which write every field into a prompt's parameter sheet
  (`frontend/src/lib/bundle/compile.ts` and `backend/app/services/bundle_builder.py`);
- the [Blueprint Parameter Reference](Blueprint-Parameter-Reference.md), generated from it.

TypeScript types for presets live in `frontend/src/types/blueprint.ts` and the Pydantic model
in `backend/app/models/blueprint.py`. A test (`schema.test.ts`) fails if the schema and the
shipped presets disagree: every preset field must be in the schema and every schema field in
the presets.

**To add or change a parameter:** edit the schema, the TypeScript type, both master presets in
`frontend/src/lib/defaults.ts`, then run both test suites, regenerate the golden fixture if the
kit output changes ([Testing](Testing.md)), and regenerate the reference page with
`python3 scripts/docs/blueprint_reference.py`.

## The 5 domains

| # | Domain (preset key) | Parameters | Covers |
| --- | --- | ---: | --- |
| 1 | Primary Char 3D (`primaryChar`) | 31 | Mostafa's stylized 3D likeness: face, skin and render target, wardrobe, camera framing, rig and performance, badge. |
| 2 | Secondary Cartoon AI (`secondaryChar`) | 17 | The cartoon 3D adult-educator avatar used for AI-generated lessons, and what it inherits from the primary. |
| 3 | Background (`background`) | 20 | Theme export mode, brand-token lock, set dressing, lighting, lens and the safe zones for diagrams, captions and top chrome. |
| 4 | Dialogue Theme (`dialogueTheme`) | 23 | Register and persona, pacing, fonts and direction, captions, diagram cards, badge placement, audio path and lip-sync. |
| 5 | Drone Design (`droneDesign`) | 28 | The Role Lens companion drone: lens, body, placement, motion, synced brand-kit motion and accessibility fallbacks. |

All 119 parameters, with their ranges and rules, are on the
[Blueprint Parameter Reference](Blueprint-Parameter-Reference.md).

## Guardrails

Some fields are not free to change. The schema marks them two ways:

- **`guardrail`**: `equals` pins a value (for example `noGlassesEnforced` is always on), `max`
  or `min` caps a number (for example `exaggerationCap` is at most 0.25).
- **`readOnly`**: the value comes from the shipped master preset, such as the drone's synced
  brand-kit motion (`switchTransitionMs` 330, its easing and origin).

`applyGuardrails(preset, canonical)` forces every such field back to its required value and
returns the list of fields it had to change. It runs:

- on every edit in the inspector, so a locked field cannot be moved;
- when presets are loaded or saved (`normalizePreset`), which also fills fields missing from
  older saved presets;
- again in both kit builders, right before any file is written.

The locked fields and why they are locked are listed on
[Brand and Guardrails](Brand-and-Guardrails.md).

## Contrast checks

Color fields can carry `contrastAgainst` (the brand colors they sit on) and `minContrast`
(3:1 when not set). Next to each such color, the inspector shows its WCAG contrast ratio
against each background as **Pass** or **Fail**. `contrastAdvisory` fields (the garment colors)
show **Low** instead of **Fail**, as a warning. Any color that reads as blue or purple gets an
**Off-palette blue/purple** badge, because blue and purple neon is off-brand.

## Live stage preview

`StagePreview.tsx` draws a 16:9 frame from the active preset: brand-token background, the
presenter silhouette at the configured framing, the drone with the active lens, caption and
badge positions. The toggles above it switch:

- **Theme:** light or dark brand tokens.
- **Presenter:** Primary 3D (`بإشراف مصطفى`) or Cartoon AI (`مولّد بالذكاء الاصطناعي`).
- **Motion:** animated drone, or the static reduced-motion lens.
- **Safe zones:** outlines the diagram, caption and top-chrome zones.

The preview raises a warning when the drone is closer to the presenter's head than
`minHeadClearancePercent`, or when a color is off-palette blue or purple.

## Presets, versions and diffs

A preset has an `id`, `name`, `slug`, semantic `version`, `description`, `tags`, `createdBy`,
`updatedAt` and the five domain objects. Two master presets ship in `defaults.ts`:

| Preset | Slug | Use |
| --- | --- | --- |
| Mostafa Master — Technical Lead (Dual Theme) | `mostafa-master-tl` | Human-supervised lessons, primary presenter, light and dark. |
| AI Draft — Solution Architect (Dark Studio) | `ai-draft-sa-dark` | AI-generated drafts, secondary avatar, dark set. |

- **Save Preset** stores the edited preset under its id (owner and author).
- **Clone Version** copies the preset with a new id, the **same slug** and the next patch
  version (`1.0.0` to `1.0.1`), so the two are linked as versions of one preset.
- **Version diff:** under the inspector, the diff viewer compares the active preset with
  another version of the same slug (the older one on the left), or with the first preset when
  there is no sibling. It lists changed fields by domain and group, and shows the JSON side by
  side.
- **Import Preset JSON** in the Preset Vault loads a preset file and normalizes it.

One-click rollback to an earlier version is on the [Roadmap](Roadmap.md).

## Exports

- **Download AI Video Generator Kit (.zip):** the active preset, plus the lesson selected in
  the Course tab (if any).
- **Export all pilot treatments:** the same kit plus `treatments/` describing the four pilot
  treatments: primary or secondary presenter, light or dark theme.

Both are built in the browser and are byte-for-byte deterministic. See
[Video Generator Kit](Video-Generator-Kit.md).
