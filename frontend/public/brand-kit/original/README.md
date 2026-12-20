# Brand kit: mostafaelsheikh.com

Exported from origin/main (commit d328f34) on 2026-12-20. Open `preview.html` to see everything at once.

| File | What it is |
| --- | --- |
| `theme-colors.css` | Light and dark tokens, as the site defines them (`:root`, system dark, `data-theme`). |
| `theme-colors.json` | The same colours as plain values. |
| `logos/<name>.svg` | Logo drawn in `currentColor`: it takes the colour of the text around it. |
| `logos/<name>-light.svg` / `-dark.svg` | Fixed ink colour for each theme (`#161713` / `#f2f3ee`), transparent background. |
| `logos/<name>-hover.svg` | Self-contained: follows the system theme and plays its accent motion on hover. Works when opened directly or inlined in HTML, not inside an `<img>` tag. |
| `logo-motion.css` | The site's logo CSS, unchanged: hover and focus states, the three accent motions, the dock ripple and reduced-motion rules. |

Logos: `complete-experience` (ALL, crown), `technical-lead` (TL, hard hat), `solution-architect` (SA, drafting cap and blueprint roll). All three share a 500 × 500 viewBox, the ring, the eye and the base.

Motions: ALL orbital sweep 4.5 s, TL structural pulse with a slight breathe 4.5 s, SA drawing trace 4.8 s, in the accent colour (`#7a4e0d` light, `#e4b15a` dark). The switch between logos is drawn by JavaScript in `components/role-lens/roleLens.motion.ts`: 330 ms, `cubic-bezier(0.22, 1, 0.36, 1)`.
