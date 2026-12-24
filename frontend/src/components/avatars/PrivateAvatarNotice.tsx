"use client";

import React from "react";
import { EyeOff } from "lucide-react";
import type { BlueprintPreset } from "@/types/blueprint";
import { PRIVATE_AVATAR_BLOCK, usesPrivateAvatar, withoutPrivateAvatars } from "@/lib/avatars/privateAvatars";

/** Says why a project with a private avatar cannot leave the studio, with the way out. Nothing for other projects. */
export function PrivateAvatarNotice({ preset, onChangePreset }: { preset: BlueprintPreset; onChangePreset?: (preset: BlueprintPreset) => void }) {
  if (!usesPrivateAvatar(preset)) return null;
  return (
    <div role="status" className="mb-3 rounded-md border border-accent bg-raised p-2 text-xs text-ink">
      <p className="flex items-start gap-1.5">
        <EyeOff className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden /> <span>{PRIVATE_AVATAR_BLOCK}</span>
      </p>
      {onChangePreset && (
        <button
          type="button"
          onClick={() => onChangePreset(withoutPrivateAvatars(preset))}
          className="mt-1.5 rounded border border-edge px-2 py-1 font-semibold text-ink hover:border-accent"
        >
          Use the studio&apos;s avatar instead
        </button>
      )}
    </div>
  );
}
