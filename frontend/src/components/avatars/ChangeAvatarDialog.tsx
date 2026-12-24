"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { EyeOff, Lock, X } from "lucide-react";
import type { AvatarKind, AvatarProfile } from "@/types/avatar";
import type { BlueprintPreset } from "@/types/blueprint";
import { AVATAR_SECTIONS, stageSwitchChanges } from "@/lib/avatars/library";
import { isPrivateAvatarId } from "@/lib/avatars/privateId";
import { AvatarPortraitView } from "./AvatarPortraitView";
import { StageSwitchDialog } from "./AvatarLibrary";

interface Props {
  avatars: AvatarProfile[];
  preset: BlueprintPreset;
  /** The slot the stage shows now (Real or Cartoon). */
  stageKind: AvatarKind;
  stageAvatars: Record<AvatarKind, AvatarProfile>;
  /** Puts the avatar in its slot of the preset and shows that slot. */
  onAssign: (avatar: AvatarProfile) => void;
  /** Shows a slot without changing the preset. */
  onShow: (kind: AvatarKind) => void;
  onClose: () => void;
}

/**
 * Change avatar, from the presenter's right-click menu: pick an avatar and it goes on stage at
 * once. A pick in the other section (Real or Cartoon) asks first and lists what changes, as in
 * the avatar library.
 */
export function ChangeAvatarDialog({ avatars, preset, stageKind, stageAvatars, onAssign, onShow, onClose }: Props) {
  const [pending, setPending] = useState<AvatarProfile | null>(null);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    first.current?.focus();
  }, []);

  useEffect(() => {
    if (pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, onClose]);

  const pick = (a: AvatarProfile) => {
    if (a.kind !== stageKind) {
      setPending(a);
      return;
    }
    if (a.id !== stageAvatars[a.kind].id) onAssign(a);
    onClose();
  };

  const cancelSwitch = useCallback(() => setPending(null), []);
  const confirmSwitch = () => {
    if (!pending) return;
    if (pending.id === stageAvatars[pending.kind].id) onShow(pending.kind);
    else onAssign(pending);
    setPending(null);
    onClose();
  };

  if (pending) {
    return (
      <StageSwitchDialog
        target={pending}
        changes={stageSwitchChanges(preset, stageAvatars[stageKind], pending, stageAvatars[pending.kind])}
        changesPreset={pending.id !== stageAvatars[pending.kind].id}
        onCancel={cancelSwitch}
        onConfirm={confirmSwitch}
      />
    );
  }

  let firstAssigned = false;
  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/50 p-4" onPointerDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-avatar-title"
        onPointerDown={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-line bg-raised text-xs shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h3 id="change-avatar-title" className="text-sm font-bold text-ink">
            Change avatar
          </h3>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-ink-muted hover:bg-ground hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-auto px-5 py-4">
          {AVATAR_SECTIONS.map((section) => {
            const list = avatars.filter((a) => a.kind === section.kind);
            return (
              <section key={section.kind} className="mb-4" aria-label={`${section.label} avatars`}>
                <h4 className="text-[13px] font-bold text-ink">{section.label}</h4>
                <p className="mb-2 text-ink-muted">
                  {section.motionLabel}.{section.kind !== stageKind ? " Picking one switches the stage and asks first." : ""}
                </p>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2">
                  {list.map((a) => {
                    const onStage = a.kind === stageKind && a.id === stageAvatars[a.kind].id;
                    const inSlot = a.id === stageAvatars[a.kind].id;
                    const ref = !firstAssigned ? first : undefined;
                    firstAssigned = true;
                    return (
                      <li key={a.id}>
                        <button
                          ref={ref}
                          type="button"
                          onClick={() => pick(a)}
                          aria-current={onStage ? "true" : undefined}
                          className={`flex w-full flex-col rounded-lg border bg-ground p-2 text-start hover:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                            onStage ? "border-accent" : "border-line"
                          }`}
                        >
                          <AvatarPortraitView avatar={a} compact className="mb-1.5 aspect-square w-full rounded-md" />
                          <span className="flex items-start justify-between gap-1">
                            <strong className="text-ink">{a.name}</strong>
                            {isPrivateAvatarId(a.id) && <EyeOff className="mt-0.5 h-3 w-3 shrink-0 text-ink-muted" aria-label="Private: only you see it, and it cannot be published" />}
                            {a.locked && <Lock className="mt-0.5 h-3 w-3 shrink-0 text-ink-muted" aria-label="Kit original" />}
                          </span>
                          <span className="text-[10px] text-ink-muted">{onStage ? "On stage" : inSlot ? `In the ${section.label} slot` : "\u00a0"}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
