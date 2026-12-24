"use client";

import React, { memo } from "react";

/**
 * Keeps what it holds as it was drawn until one of `deps` changes. The playhead moves 60 times a
 * second; the tracks behind it do not have to be drawn again for that.
 */
export const Still = memo(
  function Still({ children }: { deps: readonly unknown[]; children: React.ReactNode }) {
    return <>{children}</>;
  },
  (a, b) => a.deps.length === b.deps.length && a.deps.every((d, i) => Object.is(d, b.deps[i]))
);
