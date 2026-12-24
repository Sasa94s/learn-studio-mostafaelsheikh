/**
 * When the stage shows the final picture (the export's own drawing) over the parts being edited:
 * while a cinematic scene plays or the Cinema panel is open ("auto"), always, or never. Kept on
 * this device.
 */
export type PreviewMode = "auto" | "on" | "off";
export const PREVIEW_MODES: { id: PreviewMode; label: string }[] = [
  { id: "auto", label: "Auto" },
  { id: "on", label: "Always" },
  { id: "off", label: "Off" },
];

const KEY = "learn-studio.cinema.preview";
let mode: PreviewMode | null = null;
const listeners = new Set<() => void>();

export function previewMode(): PreviewMode {
  if (mode) return mode;
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    /* storage blocked: the default holds */
  }
  return (mode = PREVIEW_MODES.some((m) => m.id === saved) ? (saved as PreviewMode) : "auto");
}

export function setPreviewMode(next: PreviewMode): void {
  mode = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* the choice holds for this visit */
  }
  listeners.forEach((l) => l());
}

export function subscribePreviewMode(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * How large the preview draws, from how long frames take: a slow scene drops to a smaller picture
 * instead of dropping frames, and goes back up when there is time. `average` is in ms.
 */
export const PREVIEW_SCALES = [1, 0.7, 0.5] as const;
export function nextPreviewScale(scale: number, average: number): number {
  const i = PREVIEW_SCALES.findIndex((s) => s === scale);
  if (average > 13) return PREVIEW_SCALES[Math.min(PREVIEW_SCALES.length - 1, i + 1)];
  // A larger picture takes about twice as long; go up only when that still fits.
  if (average < 5) return PREVIEW_SCALES[Math.max(0, i - 1)];
  return scale;
}
