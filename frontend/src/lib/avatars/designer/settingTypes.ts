/** What a setting of the avatar designer is, and the short ways to write one. Every base (the detailed face, the simple figure) lists its settings with these. */

export type DesignValue = string | number | boolean;

/** What a tile or the preview shows closely. */
export type DesignFocus = "face" | "eyes" | "nose" | "mouth" | "head" | "figure";

export interface Option {
  id: string;
  label: string;
}
export interface SettingBase {
  id: string;
  label: string;
  /** Shown only when another setting has one of these values, or with `not`, none of them. */
  when?: { id: string; is?: readonly DesignValue[]; not?: readonly DesignValue[] };
}
export type ChoiceSetting = SettingBase & { type: "choice"; options: readonly Option[]; default: string; focus: DesignFocus };
export type ColorSetting = SettingBase & { type: "color"; swatches: readonly string[]; default: string; /** Offers "same as the hair" or "none" as an empty value. */ auto?: string };
export type SliderSetting = SettingBase & { type: "slider"; min: number; max: number; default: number };
export type SwitchSetting = SettingBase & { type: "switch"; default: boolean };
export type Setting = ChoiceSetting | ColorSetting | SliderSetting | SwitchSetting;

export interface SettingTab {
  id: string;
  label: string;
  /** How closely the preview looks while this tab is open. */
  focus: DesignFocus;
  settings: readonly Setting[];
}

export const options = (list: string): Option[] =>
  list.split(",").map((s) => {
    const label = s.trim();
    return { id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"), label };
  });
export const choice = (id: string, label: string, focus: DesignFocus, list: string | readonly Option[], when?: SettingBase["when"]): ChoiceSetting => {
  const all = typeof list === "string" ? options(list) : list;
  return { type: "choice", id, label, focus, options: all, default: all[0].id, when };
};
export const color = (id: string, label: string, swatches: readonly string[], when?: SettingBase["when"], auto?: string): ColorSetting => ({ type: "color", id, label, swatches, default: auto ? "" : swatches[0], when, auto });
/** From -100 to 100 around what is drawn, or from 0 to 100 for a strength. */
export const slider = (id: string, label: string, when?: SettingBase["when"]): SliderSetting => ({ type: "slider", id, label, min: -100, max: 100, default: 0, when });
export const strength = (id: string, label: string, by: number, when?: SettingBase["when"]): SliderSetting => ({ type: "slider", id, label, min: 0, max: 100, default: by, when });
export const toggle = (id: string, label: string, when?: SettingBase["when"]): SwitchSetting => ({ type: "switch", id, label, default: false, when });
export const unless = (id: string, ...not: DesignValue[]) => ({ id, not });
export const only = (id: string, ...is: DesignValue[]) => ({ id, is });
