/**
 * "Make animation script" from the Recording panel or the script reader: opens the Motion
 * capture panel and hands it the take to read. The request is kept until the panel takes it, so
 * it works whether the panel was open or not.
 */
export const MOTION_CAPTURE_EVENT = "learn-studio:motion-capture";

let pending: string | null = null;

export function requestMotionCapture(takeId: string): void {
  pending = takeId;
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(MOTION_CAPTURE_EVENT, { detail: takeId }));
}

/** The take waiting to be read, once. */
export function takeMotionCaptureRequest(): string | null {
  const id = pending;
  pending = null;
  return id;
}
