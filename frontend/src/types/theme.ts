import type { RoleLensId } from "./blueprint";
import type { AvatarPalette } from "./avatar";

/** How a drone style is drawn on the stage. */
export type DroneStyleKind = "vector" | "render";

/**
 * A companion drone design with one image per Role Lens. The "vector" style is the
 * production kit's SVG set (brand-kit/derived/drone), themed by the drone domain colors.
 */
export interface DroneStyle {
  id: string;
  name: string;
  kind: DroneStyleKind;
  locked: boolean;
  description: string;
  /** Image per lens for "render" styles; a lens without its own image uses "all". */
  variants: Partial<Record<RoleLensId, string>>;
  /** Width / height of the images, so the stage keeps their shape. */
  aspect: number;
}

/** Badge look for the content-source badge. */
export type BadgeStyle = "brand-pill" | "glow-pill";

/**
 * A collection: presenters, drone, badge style and palette that go together. A track
 * (course) picks one theme; the Studio theme is the default.
 */
export interface StageTheme {
  id: string;
  name: string;
  locked: boolean;
  description: string;
  primaryAvatarId: string;
  secondaryAvatarId: string;
  droneStyleId: string;
  badgeStyle: BadgeStyle;
  palette: AvatarPalette;
}
