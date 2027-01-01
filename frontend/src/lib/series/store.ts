/** The device's series, per signed-in user (or "demo"). Kept in localStorage; nothing is uploaded. */
import type { Series } from "@/types/series";
import { parseSeriesList, serializeSeriesList } from "./series";

export const seriesKey = (scope: string) => `learn-studio.series.v1.${scope}`;

export function loadSeries(scope: string): Series[] {
  if (typeof localStorage === "undefined") return [];
  return parseSeriesList(localStorage.getItem(seriesKey(scope)));
}

/** Returns false when the browser refused to keep the list. */
export function saveSeries(scope: string, list: Series[]): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    localStorage.setItem(seriesKey(scope), serializeSeriesList(list));
    return true;
  } catch {
    return false;
  }
}
