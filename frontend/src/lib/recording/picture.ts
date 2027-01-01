/** Looks at a few pixels of a camera or a shared screen, to say in words when the picture is not usable. Pure code, tested without a browser. */

export type PictureVerdict = "waiting" | "black" | "dark" | "good";

/** Brighter than this somewhere: there is a picture. Video black is 16 of 255. */
const BLACK = 24;
/** A face in a lit room is well above this on average. */
const DARK = 45;

/** `rgba` is a small copy of the picture, as canvas image data. Only a camera can be too dark: a screen may be dark by choice. */
export function pictureVerdict(rgba: ArrayLike<number>, kind: "camera" | "screen"): PictureVerdict {
  const pixels = Math.floor(rgba.length / 4);
  if (!pixels) return "waiting";
  let sum = 0;
  let top = 0;
  for (let i = 0; i < pixels * 4; i += 4) {
    const light = 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
    sum += light;
    top = Math.max(top, light);
  }
  if (top <= BLACK) return "black";
  return kind === "camera" && sum / pixels < DARK ? "dark" : "good";
}

export const PICTURE_ADVICE: Record<"camera" | "screen", Record<PictureVerdict, string>> = {
  camera: {
    waiting: "Waiting for the picture…",
    black: "The picture is black. Open the camera's cover, or pick another camera.",
    dark: "The picture is dark. Put a light in front of you, not behind you.",
    good: "This is how you will look.",
  },
  screen: {
    waiting: "Waiting for the picture…",
    black: "The picture is black. Some apps hide protected video; pick another window, or the whole screen.",
    dark: "",
    good: "This is what will be recorded.",
  },
};
