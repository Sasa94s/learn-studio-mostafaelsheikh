/** Where a font comes from. Brand and catalog fonts are read-only library entries. */
export type FontSource = "brand" | "catalog" | "upload" | "url-file" | "url-css";

export type FontFormat = "woff2" | "woff" | "truetype" | "opentype";

/** What the font is meant for; the picker groups by it. */
export type FontScript = "arabic" | "latin" | "mono";

export interface FontAsset {
  id: string;
  /** CSS font-family name the stage uses. */
  family: string;
  source: FontSource;
  script: FontScript;
  /** Brand fonts and the catalog are read-only. Their ids start with "brand-" or "catalog-". */
  locked: boolean;
  /** https link: a font file (url-file) or a font stylesheet from an allowed host (url-css, catalog). */
  url?: string;
  /** Uploaded font file as a data URL (upload). */
  dataUrl?: string;
  format?: FontFormat;
  /** Original file name of an upload. */
  fileName?: string;
  updatedAt: string;
}

/** Text boxes on the stage that the typography panel styles. */
export type TextLayerId = "captions" | "diagram" | "lockup" | "badge";

export type TextAlign = "start" | "center" | "end";

/** Overrides for one text layer. A missing field keeps the preset's default look. */
export interface TextStyle {
  fontFamily?: string;
  /** Multiplies the layer's default size. */
  fontSizeScale?: number; // 0.6 - 2.0
  fontWeight?: 400 | 500 | 600 | 700 | 800;
  lineHeight?: number; // 1.0 - 2.2
  letterSpacingEm?: number; // -0.05 - 0.2
  align?: TextAlign;
  direction?: "auto" | "rtl" | "ltr";
  /** Text color, hex. Not allowed on the lockup and badge, which keep the brand colors. */
  colorHex?: string;
}

export type PresetTypography = Partial<Record<TextLayerId, TextStyle>>;
