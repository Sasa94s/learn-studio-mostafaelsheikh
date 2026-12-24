/** How the camera frames a rigged model, and how much is drawn around that view. Plain numbers, without three.js. */
import type { VisibleParts } from "@/types/animationScript";

/** What part of the model the camera frames, as shares of its height from the feet. */
export const FRAMING: Record<VisibleParts, { from: number; to: number }> = {
  face: { from: 0.8, to: 1.0 },
  "face-hands": { from: 0.5, to: 1.0 },
  "upper-body": { from: 0.42, to: 1.0 },
  "full-body": { from: -0.02, to: 1.02 },
};

/** How wide the view is, as a share of the model's height (room for gestures). */
export const WIDTH_SHARE: Record<VisibleParts, number> = { face: 0.16, "face-hands": 0.42, "upper-body": 0.5, "full-body": 0.55 };

/** Picture drawn around the view, in shares of its width on each side and of its height above. */
export interface Room {
  side: number;
  top: number;
}

/** As far from the middle as an arm goes to the side, and as high, in shares of the model's height. */
const ARM = { side: 0.55, top: 1.25 };

/** The room around the view for arms thrown wide or up. */
export function roomAround(visible: VisibleParts, aspect: number): Room {
  if (visible === "face") return { side: 0, top: 0 };
  const { from, to } = FRAMING[visible];
  const height = Math.max(to - from, WIDTH_SHARE[visible] / aspect);
  const middle = (from + to) / 2;
  return { side: Math.max(0, ARM.side / (height * aspect) - 0.5), top: Math.max(0, (ARM.top - middle) / height - 0.5) };
}
