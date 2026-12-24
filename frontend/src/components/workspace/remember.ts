/** Keeps a window's size and place in this browser. A view setting: never part of a project. */
const KEY = "learn-studio.windows.v1";

function all(): Record<string, unknown> {
  try {
    const d = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    return d && typeof d === "object" ? d : {};
  } catch {
    return {};
  }
}

/** The saved numbers of a window, or null when there are none or one of them is not a number. */
export function recallWindow<K extends string>(name: string, keys: readonly K[]): Record<K, number> | null {
  const d = all()[name] as Record<string, unknown> | undefined;
  if (!d || typeof d !== "object" || !keys.every((k) => Number.isFinite(d[k]))) return null;
  return Object.fromEntries(keys.map((k) => [k, d[k]])) as Record<K, number>;
}

export function rememberWindow(name: string, value: Record<string, number>): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...all(), [name]: value }));
  } catch {
    /* storage full or blocked: the size holds for this visit */
  }
}
