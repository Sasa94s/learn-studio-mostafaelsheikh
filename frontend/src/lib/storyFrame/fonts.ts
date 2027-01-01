/** Gets the frame's fonts ready before it is drawn. They ship inside the app, so this works offline. */
import { ensureFontLoaded } from "@/lib/typography/fontLoader";
import { BUILT_IN_FONTS } from "@/lib/typography/fonts";
import type { StoryFrameSettings } from "./types";

export async function loadStoryFonts(s: Pick<StoryFrameSettings, "seriesFont" | "episodeFont" | "tileFont">): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const families = [...new Set([s.seriesFont, s.episodeFont, s.tileFont])];
  await Promise.all(
    families.map(async (family) => {
      const font = BUILT_IN_FONTS.find((f) => f.family === family);
      if (font) await ensureFontLoaded(font).catch(() => undefined);
      await Promise.all([600, 700].map((w) => document.fonts.load(`${w} 32px "${family}"`, "جزء Part 1").catch(() => [])));
    })
  );
}
