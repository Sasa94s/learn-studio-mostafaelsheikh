/**
 * Loads the images a video export draws (presenter and drone) as decoded bitmaps, once per
 * render, on the author's device.
 */
import { avatarPicture } from "@/lib/avatars/avatarPicture";
import type { BlueprintPreset } from "@/types/blueprint";
import type { AvatarProfile } from "@/types/avatar";
import type { StageTheme } from "@/types/theme";
import { droneFileName } from "@/lib/bundle/compile";
import { droneImageFor, stageDroneStyle } from "@/lib/themes/themes";
import { assetUrl } from "@/lib/stage/assetStore";
import { STUDIO_BACKGROUNDS, backgroundItem } from "@/lib/stage/componentTemplates";
import { resolveStageLayout } from "@/lib/stage/layout";
import { avatarVoiceMotion } from "@/lib/voiceMotion/settings";
import type { FrameAsset, StageAssets } from "./frame";

/**
 * The kit's drone SVG themed without changing the file: the SVG picks dark colors with a media
 * query, so this switches that query on or off, sets the shell color and turns off its own float
 * (the export draws the preset's hover). Same rule as the stage preview.
 */
export function themeDroneSvg(svg: string, theme: "light" | "dark", shellHex: string, still: boolean): string {
  let themed = svg.replace("@media (prefers-color-scheme: dark)", theme === "dark" ? "@media all" : "@media not all");
  const extra = `.drone-float{animation:none!important}svg{--shell:${shellHex}!important}${still ? "*{animation:none!important}" : ""}`;
  themed = themed.replace("</style>", `${extra}</style>`);
  return themed;
}

async function imageFromUrl(url: string, fallbackSize?: { width: number; height: number }): Promise<FrameAsset> {
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  await img.decode();
  const width = img.naturalWidth || fallbackSize?.width || 420;
  const height = img.naturalHeight || fallbackSize?.height || 300;
  // A bitmap draws faster than an <img> for every frame; SVGs need an explicit size.
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(img, { resizeWidth: width, resizeHeight: height });
      return { image: bmp, width, height };
    } catch {
      /* some SVGs cannot become bitmaps: draw the <img> itself */
    }
  }
  return { image: img, width, height };
}

/** An avatar's picture, and whether it is a kit cut-out. */
export async function loadPresenterPicture(avatar: AvatarProfile): Promise<Pick<StageAssets, "presenter" | "presenterIsCutout">> {
  const { src, cutout } = avatarPicture(avatar);
  return { presenter: src ? await imageFromUrl(src).catch(() => null) : null, presenterIsCutout: cutout };
}

export async function loadStageAssets(
  preset: BlueprintPreset,
  avatar: AvatarProfile,
  theme: "light" | "dark",
  stageTheme: StageTheme,
  base = "/brand-kit"
): Promise<StageAssets> {
  const d = preset.droneDesign;
  const droneStyle = stageDroneStyle(preset, stageTheme);
  const render = droneImageFor(droneStyle, d.activeLens);

  const picture = loadPresenterPicture(avatar);
  const drone = (async () => {
    if (render) return imageFromUrl(render);
    const res = await fetch(`${base}/derived/drone/${droneFileName(d.activeLens)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const svg = themeDroneSvg(await res.text(), theme, theme === "dark" ? d.shellHexDark : d.shellHexLight, true);
    return imageFromUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, { width: 420, height: 300 });
  })().catch(() => null);

  const background = (async () => {
    // Video backgrounds are not drawn in exports yet: the studio background or the wall shows.
    const own = backgroundItem(preset);
    const ownUrl = own && own.kind !== "video" ? await assetUrl(own.id) : undefined;
    const studio = resolveStageLayout(preset).components?.background;
    const url = ownUrl ?? (studio && STUDIO_BACKGROUNDS[studio]);
    return url ? imageFromUrl(url, { width: 1920, height: 1080 }) : null;
  })();

  return { voiceMotion: avatarVoiceMotion(avatar), background: await background, ...(await picture), drone: await drone };
}
