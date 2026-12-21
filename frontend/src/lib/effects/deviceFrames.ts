/**
 * Device frames drawn in CSS around a layer: no image files, so nothing is added to or taken
 * from brand-kit/original, and the frames scale cleanly at any size. Colors are neutral greys
 * that read on both the light and the dark theme.
 */
import type { DeviceKind } from "@/types/effects";

export interface DeviceFrameSpec {
  label: string;
  /** Bezel around the screen in percent of the frame width (top, right, bottom, left). */
  bezel: [number, number, number, number];
  /** Outer corner radius in percent of the frame width. */
  radius: number;
  /** Screen corner radius in percent of the frame width. */
  screenRadius: number;
  /** A keyboard base under the screen (laptop), in percent of the frame width. */
  baseHeight?: number;
  /** A stand under the screen (monitor), in percent of the frame width. */
  standHeight?: number;
  /** A notch at the top (phone). */
  notch?: boolean;
  /** A browser toolbar with three dots and an address bar. */
  toolbar?: boolean;
}

export const DEVICE_FRAMES: Record<DeviceKind, DeviceFrameSpec> = {
  laptop: { label: "Laptop", bezel: [3.2, 2.6, 3.6, 2.6], radius: 2.4, screenRadius: 0.6, baseHeight: 3 },
  monitor: { label: "Monitor", bezel: [2, 2, 4.4, 2], radius: 1.6, screenRadius: 0.4, standHeight: 9 },
  tablet: { label: "Tablet", bezel: [5, 5, 5, 5], radius: 7, screenRadius: 2.4 },
  phone: { label: "Phone", bezel: [6, 4.5, 6, 4.5], radius: 14, screenRadius: 9, notch: true },
  browser: { label: "Browser window", bezel: [7, 0.6, 0.6, 0.6], radius: 1.8, screenRadius: 0.6, toolbar: true },
};

export const DEVICE_FINISH = {
  dark: { body: "#1D1E1A", edge: "#3D4038", detail: "#4E5248", glass: "#0E0F0C" },
  light: { body: "#E7E6DE", edge: "#CFCAB8", detail: "#9AA094", glass: "#FBFBF7" },
} as const;
