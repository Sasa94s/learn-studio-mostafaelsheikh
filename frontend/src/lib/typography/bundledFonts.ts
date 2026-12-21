/**
 * The catalog fonts ship inside the app (Fontsource packages, SIL Open Font License), so they
 * load with no network: in the browser preview, the static build and the Mac app. Each family's
 * CSS is a separate chunk, loaded only when the font is picked; the browser then fetches only the
 * weights and scripts (unicode ranges) the stage uses.
 *
 * Keep in step with CATALOG_FONTS in fonts.ts (a test checks).
 */
export const BUNDLED_CATALOG_FONTS: Record<string, () => Promise<unknown>> = {
  "catalog-cairo": () => Promise.all([import("@fontsource/cairo/400.css"), import("@fontsource/cairo/500.css"), import("@fontsource/cairo/600.css"), import("@fontsource/cairo/700.css")]),
  "catalog-readex-pro": () => Promise.all([import("@fontsource/readex-pro/400.css"), import("@fontsource/readex-pro/500.css"), import("@fontsource/readex-pro/600.css"), import("@fontsource/readex-pro/700.css")]),
  "catalog-tajawal": () => Promise.all([import("@fontsource/tajawal/400.css"), import("@fontsource/tajawal/500.css"), import("@fontsource/tajawal/700.css"), import("@fontsource/tajawal/800.css")]),
  "catalog-almarai": () => Promise.all([import("@fontsource/almarai/400.css"), import("@fontsource/almarai/700.css"), import("@fontsource/almarai/800.css")]),
  "catalog-noto-kufi-arabic": () => Promise.all([import("@fontsource/noto-kufi-arabic/400.css"), import("@fontsource/noto-kufi-arabic/500.css"), import("@fontsource/noto-kufi-arabic/600.css"), import("@fontsource/noto-kufi-arabic/700.css")]),
  "catalog-noto-naskh-arabic": () => Promise.all([import("@fontsource/noto-naskh-arabic/400.css"), import("@fontsource/noto-naskh-arabic/500.css"), import("@fontsource/noto-naskh-arabic/600.css"), import("@fontsource/noto-naskh-arabic/700.css")]),
  "catalog-ibm-plex-sans": () => Promise.all([import("@fontsource/ibm-plex-sans/400.css"), import("@fontsource/ibm-plex-sans/500.css"), import("@fontsource/ibm-plex-sans/600.css"), import("@fontsource/ibm-plex-sans/700.css")]),
  "catalog-inter": () => Promise.all([import("@fontsource/inter/400.css"), import("@fontsource/inter/500.css"), import("@fontsource/inter/600.css"), import("@fontsource/inter/700.css")]),
  "catalog-manrope": () => Promise.all([import("@fontsource/manrope/400.css"), import("@fontsource/manrope/500.css"), import("@fontsource/manrope/600.css"), import("@fontsource/manrope/700.css")]),
  "catalog-ibm-plex-mono": () => Promise.all([import("@fontsource/ibm-plex-mono/400.css"), import("@fontsource/ibm-plex-mono/500.css"), import("@fontsource/ibm-plex-mono/600.css"), import("@fontsource/ibm-plex-mono/700.css")]),
  "catalog-fira-code": () => Promise.all([import("@fontsource/fira-code/400.css"), import("@fontsource/fira-code/500.css"), import("@fontsource/fira-code/600.css"), import("@fontsource/fira-code/700.css")]),
};
