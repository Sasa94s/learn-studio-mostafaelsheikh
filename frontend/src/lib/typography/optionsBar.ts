/**
 * Helpers for the options bar over the stage (components/stage/OptionsBar.tsx).
 */
import type { StageLayerId } from "@/types/blueprint";
import type { TextLayerId } from "@/types/typography";
import { TEXT_LIMITS } from "./style";

/**
 * Which text the options bar edits: the selected box's text (captions or the diagram card);
 * with any other selection, or none, the text it showed before.
 */
export function optionsTextLayer(selected: StageLayerId | null, previous: TextLayerId): TextLayerId {
  return selected === "captions" || selected === "diagram" ? selected : previous;
}

/**
 * One step bigger (+1) or smaller (-1): 5% of the layer's own size, snapped to the 5% grid and
 * kept in range, like Office's Grow and Shrink Font. 100% clears the override.
 */
export function nextFontScale(scale: number, dir: 1 | -1): number | undefined {
  const { min, max, step } = TEXT_LIMITS.fontSizeScale;
  const units = scale / step;
  const base = dir > 0 ? Math.floor(units + 1e-9) : Math.ceil(units - 1e-9);
  const next = Math.round(Math.min(max, Math.max(min, (base + dir) * step)) * 100) / 100;
  return next === 1 ? undefined : next;
}
