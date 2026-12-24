/** Where the people of an acted scene stand, in percent of the frame, for any frame shape. */
export interface Place {
  /** The middle of the feet. */
  x: number;
  feetY: number;
  /** The middle of the face. */
  headY: number;
  /** An adult's height as a share of the frame's height. */
  height: number;
}

/** The face's middle over the feet, in hundredths of an adult's height. */
export const faceUp = (size: number, head: number) => (71.5 + 14 * head) * size;

/** How much of an adult's height one person needs in width, so nobody's hands reach the next. */
const REACH = 0.6;

export function stagePlaces(cast: { size: number; head: number }[], aspect: number): Place[] {
  const n = cast.length;
  const feetY = aspect > 1.4 ? 96 : aspect > 0.9 ? 90 : 80;
  // As tall as the frame lets it be with room for everyone's hands.
  const height = Math.min(aspect > 1.4 ? 0.8 : 0.72, (0.92 * aspect) / (n * REACH));
  const step = Math.min(92 / n, (height * REACH * 100 * 1.4) / aspect);
  return cast.map((c, i) => ({ x: 50 + (i - (n - 1) / 2) * step, feetY, headY: feetY - faceUp(c.size, c.head) * height, height }));
}
