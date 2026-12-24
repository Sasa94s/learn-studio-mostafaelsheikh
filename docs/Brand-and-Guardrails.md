# Brand and Guardrails

Learn Studio is part of the `mostafaelsheikh.com` brand. This page lists the brand sources,
how they are layered, and the rules that no change to the code, the presets or the exported
kits may break. Reviewers should check every pull request against the
[checklist](#review-checklist) at the end.

## Brand tiers

| Tier | What | Where | Rule |
| --- | --- | --- | --- |
| 1. Immutable source | The `mostafaelsheikh.com` brand kit, exported from `origin/main` at commit `d328f34` | `frontend/public/brand-kit/original/` | Never edit, recolor, simplify or regenerate. Checksums must stay unchanged. |
| 2. Presenter likeness | Mostafa ElSheikh's portrait: no glasses, trimmed short beard and mustache, short dark hair, dark charcoal crewneck | Primary and secondary presenter domains | Both presenters share the likeness lock. |
| 3. Platform extensions | Learn wordmarks, companion drone shells, learn tokens | `frontend/public/brand-kit/derived/` | New or edited assets go here only, never in `original/`. |

### What is in `original/`

- `theme-colors.css` and `theme-colors.json`: the 12 core tokens for light and dark themes.
- `logos/`: the three Role Lens logos, `complete-experience` (ALL), `technical-lead` (TL) and
  `solution-architect` (SA), each as a `currentColor` SVG, a light and a dark variant, and a
  self-contained hover variant. All share a 500 x 500 viewBox.
- `logo-motion.css`: the site's logo CSS (hover, focus, the three accent motions, reduced
  motion).
- `README.md` and `preview.html` from the kit.

### What is in `derived/`

- `wordmarks/`: `wordmark-intro-{light,dark}.svg` and `wordmark-compact-{light,dark}.svg`
  (the compact ones are also copied to the top of `derived/`).
- `drone/`: `drone-all.svg`, `drone-technical-lead.svg`, `drone-solution-architect.svg` and
  `drone-motion.css`.
- `tokens/`: `learn-tokens.css` and `learn-tokens.json`, the core tokens verbatim plus
  semantic extensions and a WCAG contrast report.
- `backgrounds/`: the dark and light studio photos of the approved lesson frames, with the
  presenter, box, drone and texts removed. Stage backgrounds from the component templates.
- `presenters/`: cut-outs of Mostafa's approved presenter images, cropped and background-removed
  from the images he sent on 2026-12-21: `studio-primary`, `studio-cartoon`, three head crops
  (`studio-head-neutral`, `-smile`, `-serious`), and the Concept theme's `concept-primary` and
  `concept-cartoon` (all `.webp`).
  The cut-outs are framed wide enough to keep the whole head, both shoulders and the hands:
  overlapping cards, labels and a second figure in the source images are painted out or
  removed, and where the source image ends at the waist the bottom edge fades out instead of
  stopping in a hard line. Each kit avatar's `glassesAnchor` in `lib/avatars/library.ts` is
  measured on its cut-out, so a re-cut must update it.
  The Concept AI avatar was cut off at the chest, the left shoulder and the right side by the
  card it sits in. Its missing body (hoodie, pockets, second hand) was drawn in with Stable
  Diffusion inpainting (`sd-legacy/stable-diffusion-inpainting`, run locally on CPU, so the image
  never left the machine), and the original face and upper body were pasted back over it.
  `look-*.webp` are the [original looks](Original-Looks.md): our own characters, drawn in
  `scripts/looks/`, not pictures of Mostafa.
- `drone-renders/`: the cream sphere drone per lens (`studio-drone-all`, `-technical-lead`,
  `-solution-architect`) and the Concept quadcopter (`concept-drone`).

The full images he sent, including the ID-style portrait reference photo, are kept as
read-only references in `shared/presenter-references/`, outside the public build. On
2026-12-21 he also resent `brand-kit.zip`; it is byte-for-byte identical to `original/`.

## The 12 core tokens

| Token | Light | Dark |
| --- | --- | --- |
| `--ground` | `#f3f2eb` | `#0e0f0c` |
| `--surface` | `#fbfbf7` | `#171814` |
| `--raised` | `#e7e6de` | `#21231d` |
| `--ink` | `#161713` | `#f2f3ee` |
| `--ink-body` | `#3a3d34` | `#c6c8bf` |
| `--ink-muted` | `#4e5248` | `#9aa094` |
| `--line` | `#ddd9cc` | `#2c2e28` |
| `--edge` | `#cfcab8` | `#3d4038` |
| `--accent` | `#7a4e0d` | `#e4b15a` |
| `--accent-ink` | `#fffaf3` | `#1a140c` |
| `--danger` | `#8f1d1d` | `#ffb4a8` |
| `--ok` | `#145c45` | `#b7e0c8` |

The Tailwind theme (`frontend/tailwind.config.ts`) maps these to classes such as `bg-ground`,
`text-ink` and `border-edge`. Use the tokens; do not add new colors to the UI.

## Role Lens and motion

- **Lenses:** `all` (Complete Experience), `technical-lead` and `solution-architect`. The
  `mostafaelsheikh.com` site calls them `all`, `leader` and `architect`;
  `frontend/src/lib/brand/roleLensSync.ts` maps between the two.
- **Lens motions:** ALL orbital sweep 4.5 s, TL structural pulse 4.5 s with a breathe up to
  scale 1.018, SA drawing trace 4.8 s, in the accent color.
- **Lens switch:** 330 ms, `cubic-bezier(0.22, 1, 0.36, 1)`. This is synced with
  `components/role-lens/roleLens.motion.ts` in the `mostafaelsheikh.com` repository at
  `d328f34`, recorded in presets as
  `switchTransitionOrigin: "synced-roleLens.motion.ts@d328f34"`. Older presets with
  `"proposal-from-brand-kit-readme"` still load. The values live in `roleLensSync.ts`
  (`ROLE_LENS_SYNCED_COMMIT`, `ROLE_LENS_TRANSITION_MS`, `ROLE_LENS_EASING_CSS`). If the site's
  timing changes, update those constants, the master presets and this page together.
- The lens describes the lesson's engineering perspective. It never signals whether content
  is human-reviewed or AI-generated; the content-source badge does that.

## Locked rules

These are enforced in code by the blueprint guardrails (see
[Blueprint Studio](Blueprint-Studio.md#guardrails)) and by both kit builders.

| Rule | Field(s) | Why |
| --- | --- | --- |
| Primary presenter badge is human-supervised | `primaryChar.badgeTextAr` = `بإشراف مصطفى`, `badgeTextEn` = `Human-supervised` | The primary presenter stands for reviewed content. |
| Secondary avatar badge is AI-generated | `secondaryChar.badgeTextAr` = `مولّد بالذكاء الاصطناعي`, `badgeTextEn` = `AI-generated` | The AI avatar stands for AI content. |
| Synthesized narration is disclosed | `primaryChar.discloseSynthesizedAudioIfUsed` | Path B audio must always be disclosed. |
| Cartoon exaggeration at most 0.25 | `secondaryChar.exaggerationCap` | Above 0.25 reads as a children's mascot. |
| Brand tokens only | `background.enforceBrandTokensOnly` | Drawn backgrounds use the 12 tokens. The studio photos come from the approved lesson frames. |
| No unauthorized voice clone | `dialogueTheme.forbidUnauthorizedVoiceClone` | Voice cloning without consent is never allowed. The [voice library](Avatar-Persona.md#voice-library) holds only versions of Mostafa's own voice, each with his consent and the model file's SHA-256; only the owner can see or change it. |
| Audio, captions and lip-sync stay separate | `dialogueTheme.separateAudioCaptionsLipsync` | Audio can be swapped without re-timing. |
| Exact Role Lens SVG paths | `droneDesign.useExactBrandKitSvgPaths` | Lens geometry is Tier 1. |
| Synced brand-kit motion | `droneDesign` motion fields and `brandKitCommitRef` (read-only) | They come from the brand kit, not the studio. |

## Typography

The brand fonts (IBM Plex Sans Arabic, Plus Jakarta Sans, JetBrains Mono) are read-only and
stay the defaults of every preset. The studio's Typography panel may put another font first on a
text layer, but the brand fonts always remain as fallback, and **Reset to brand** removes the
override. The lockup and the content-source badge change only typeface, size and weight, never
their colors. Text colors under 4.5:1 contrast and blue or purple text are flagged. Brand and
catalog fonts ship inside the app, so they work offline. Fonts added by link load
only from `https` font files or from `fonts.googleapis.com`, `fonts.bunny.net` and
`api.fontshare.com` stylesheets. See [Blueprint Studio](Blueprint-Studio.md#typography-and-fonts).

## Themes, glasses and neon

Since 2026-12-21, glasses and the neon palette are **look settings**, not locks
(Mostafa's decision: he may wear glasses in one shot and not in another, and the Concept
theme uses neon accents).

- The default **Studio** theme keeps the brand rules: no glasses, no blue or purple neon.
  Both master presets ship with `noGlassesEnforced` and `forbidBluePurpleNeon` on.
- Each avatar has **Wears glasses** and **Palette** (brand or neon) settings. Putting an avatar
  on stage copies them into the preset (`noGlassesEnforced`, `forbidBluePurpleNeon`), where the
  Parameters panel can change them for that preset.
- The prompts follow the settings: with glasses on, the presenter prompt says so and
  "glasses, eyewear" leaves the negative list; with neon allowed, "blue neon, purple neon,
  cyberpunk lighting" leaves it too. With the defaults, prompts are unchanged.
- A blue or purple wardrobe needs the neon palette; the stage flags blue or purple only while
  the preset forbids neon.
- Effect colors (shadow, border, colorize, animated background) follow the same rule: while the
  preset forbids neon, a blue or purple pick is drawn as a brand color and the Effects panel
  warns ([Visual Effects](Visual-Effects.md#brand-rules)).
- Per-scene or per-paragraph overrides (glasses on in one shot, off in the next) come with
  scenes (PR D).

## Presenters and governance

- **Primary presenter:** human stylized 3D likeness, used only for lessons with the
  `بإشراف مصطفى` badge.
- **Secondary presenter:** cartoon 3D adult educator with the same likeness, wardrobe, camera
  and rig (ARKit-52 or Oculus 15 visemes), used for `مولّد بالذكاء الاصطناعي` lessons.
- Only an owner or reviewer can make a lesson human-supervised. The AI pipeline's output is
  always AI-generated. Details: [Content Governance](Content-Governance.md).
- Script, audio (Path A human recording or Path B synthesized narration), captions and lip-sync
  cues are separate tracks.
- **Avatars:** the two kit avatars are read-only; new looks are clones. Every avatar keeps the
  no-glasses lock, blue or purple wardrobe is refused, and only the owner can upload a
  portrait or change an avatar (`avatar:manage`). Portraits are stored in the studio's data,
  not in `brand-kit/`, so neither `original/` nor `derived/` changes.
- **Private avatars:** cartoons that belong to others are for the owner's previews only and never
  leave the studio ([Private Avatars](Private-Avatars.md)). Never add one to the repository.
- **Stage editor:** dragging boxes on the stage only changes preset fields inside their schema
  ranges, and the lockup and content-source badge stay fixed on top. The stage shows the
  production kit's drone SVGs from `derived/drone/` without editing the files.

## Review checklist

Before merging a change, confirm:

- [ ] Nothing under `frontend/public/brand-kit/original/` changed.
- [ ] The 12 core tokens and the 500 x 500 Role Lens SVG paths are untouched.
- [ ] New or changed assets are in `derived/`.
- [ ] No blue or purple neon in the Studio theme's UI, preview or prompts (other themes only through the neon palette).
- [ ] The 330 ms lens switch still matches `roleLens.motion.ts` in `mostafaelsheikh.com`.
- [ ] Only owner and reviewer can grant `بإشراف مصطفى`; the AI pipeline stays `مولّد بالذكاء الاصطناعي`.
- [ ] `forbidUnauthorizedVoiceClone` stays true and the audio, caption and lip-sync tracks stay separate.
