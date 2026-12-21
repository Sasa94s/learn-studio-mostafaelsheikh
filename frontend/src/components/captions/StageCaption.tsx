"use client";

import React from "react";
import { useCurrentCaption, type CurrentCaption } from "./useCurrentCaption";

/** Hands the stage the caption at the playhead (render prop), from the scene's caption tracks. */
export function StageCaption({ children }: { children: (caption: CurrentCaption | null) => React.ReactNode }) {
  return <>{children(useCurrentCaption())}</>;
}
