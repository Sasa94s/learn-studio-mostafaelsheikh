"use client";

import type { ReactNode } from "react";
import type { AvatarProfile } from "@/types/avatar";
import type { MenuEntry } from "@/components/workspace/ContextMenu";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { faceMapFor } from "@/lib/avatars/pictureFace";
import { rigSourceFor } from "@/lib/avatars/rigStore";
import { getMediaStore } from "@/lib/media/localStore";
import { TALK_PRESETS, TALK_STYLES } from "@/lib/cinema/talkStyles";
import { actingClip, setActing, setOwnMoves, setTalkStyle, startActing } from "@/lib/cinema/timeline";

/**
 * The "Acting style" entry of the presenter's right-click menu. It reads the open scene, so it
 * is a component that hands the entry to the menu around it.
 */
export function TalkMenu({ avatar, onPick, children }: { avatar: AvatarProfile; onPick: () => void; children: (entry: MenuEntry) => ReactNode }) {
  const { scene, video, editScene, setVideo, canEdit } = useStudioScene();
  const acting = actingClip(scene)?.payload;
  const others = acting ? video.scenes.some((s) => actingClip(s)?.payload.style !== acting.style) : false;
  const poses = !!rigSourceFor(avatar, getMediaStore) || !!faceMapFor(avatar);
  return children({
    label: "Acting style",
    disabled: !canEdit || !scene,
    hint: canEdit ? "This lesson has no scene yet" : "Read-only for your role",
    submenu: [
      ...(poses ? [] : [{ label: "This picture only moves naturally", disabled: true, hint: "Give the avatar a 3D model, or use a Cartoon avatar, to see the styles" }]),
      ...(acting
        ? [
            {
              label: "Each style has its own hands and face",
              checked: !acting.sharedMoves,
              onSelect: () => {
                setVideo({ ...video, scenes: setOwnMoves(video.scenes, !!acting.sharedMoves) });
                onPick();
              },
            },
          ]
        : []),
      ...TALK_STYLES.flatMap((id, i): MenuEntry[] => [
        ...(TALK_PRESETS[id].group !== TALK_PRESETS[TALK_STYLES[i - 1]]?.group ? [{ kind: "heading" as const, label: TALK_PRESETS[id].group }] : []),
        {
          label: TALK_PRESETS[id].label,
          checked: acting?.style === id,
          onSelect: () => {
            editScene((s) => setTalkStyle(s, id, startActing(video.scenes)));
            onPick();
          },
        },
      ]),
      { kind: "separator" as const },
      { label: "Does not speak", checked: !acting, onSelect: () => editScene((s) => setActing(s, null)) },
      ...(acting && video.scenes.length > 1
        ? [{ label: "Use in every scene", disabled: !others, hint: "Every scene acts this way already", onSelect: () => setVideo({ ...video, scenes: video.scenes.map((s) => setTalkStyle(s, acting.style, startActing(video.scenes))) }) }]
        : []),
    ],
  });
}
