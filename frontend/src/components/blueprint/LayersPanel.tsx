"use client";

import React from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Lock, Trash2 } from "lucide-react";
import type { BlueprintPreset, StageLayerId } from "@/types/blueprint";
import { captionPlacement, findAsset, isAssetLayer, layerLabel, moveLayer, resolveStageLayout, type StagePatch } from "@/lib/stage/layout";
import { stageTemplate } from "@/lib/stage/templates";

interface Props {
  preset: BlueprintPreset;
  canWrite: boolean;
  selectedLayer: StageLayerId | null;
  onSelectLayer: (layer: StageLayerId) => void;
  onHoverLayer: (layer: StageLayerId | null) => void;
  onPatch: (patch: StagePatch) => void;
  /** Takes imported items off the stage. */
  onDeleteAssets?: (layers: StageLayerId[]) => void;
  /** Opens the template picker. */
  onNewFromTemplate?: () => void;
}

function summary(preset: BlueprintPreset, layer: StageLayerId, layout: ReturnType<typeof resolveStageLayout>): string {
  const p = preset.primaryChar;
  const d = preset.droneDesign;
  const bg = preset.background;
  const asset = findAsset(layout, layer);
  if (asset) return `${asset.kind} · x ${asset.xPercent}% · y ${asset.yPercent}% · ${asset.widthPercent}% wide`;
  if (layer === "presenter") return `x ${p.subjectCenterXPercent}% · eye line ${p.eyeLineYPercent}% · ${p.focalLengthMm}mm`;
  if (layer === "drone")
    return `x ${d.anchorXPercent}% · y ${d.anchorYPercent}% · ${d.scalePercentOfFrame}% wide · ${d.activeLens}${
      layout.droneLink ? ` · presents ${layerLabel(layout, layout.droneLink).toLowerCase()}` : ""
    }`;
  if (layer === "diagram") return `x ${bg.diagramZoneXPercent}% · y ${layout.diagramTopPercent}% · ${bg.diagramZoneWidthPercent}% wide`;
  const c = captionPlacement(preset);
  return `${c.edge} edge · ${c.inset}% in · centre ${c.along}% · ${c.width}% wide`;
}

/** Stage layers, front first. Reorder, hide, and pick a layer to edit its parameters. */
export function LayersPanel({ preset, canWrite, selectedLayer, onSelectLayer, onHoverLayer, onPatch, onDeleteAssets, onNewFromTemplate }: Props) {
  const layout = resolveStageLayout(preset);
  const template = stageTemplate(layout);
  const frontFirst = [...layout.layerOrder].reverse();
  const btn = "rounded border border-edge p-1 text-ink hover:border-accent disabled:opacity-30";

  return (
    <div className="space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-ground px-3 py-2">
        <span>
          Template: <strong className="text-ink">{template.name}</strong>
        </span>
        {onNewFromTemplate && (
          <button type="button" disabled={!canWrite} onClick={onNewFromTemplate} className="text-accent underline disabled:opacity-40">
            New from template…
          </button>
        )}
      </div>
      <p className="text-ink-muted">
        Top of the list is the front of the stage. Click a layer, or a box on the stage, to edit its parameters. Drag
        boxes on the stage to move them and drag the corner handle to resize. With the stage focused, arrow keys
        nudge the selected box (Shift for bigger steps, Alt to resize).
      </p>
      <ul className="divide-y divide-line rounded-lg border border-line bg-ground" aria-label="Stage layers">
        {frontFirst.map((id, i) => {
          const hidden = layout.hiddenLayers.includes(id);
          const selected = selectedLayer === id;
          return (
            <li
              key={id}
              className={`flex items-center gap-2 px-3 py-2 ${selected ? "bg-raised" : ""}`}
              onMouseEnter={() => onHoverLayer(id)}
              onMouseLeave={() => onHoverLayer(null)}
            >
              <button
                type="button"
                onClick={() => onSelectLayer(id)}
                aria-pressed={selected}
                className="min-w-0 flex-1 text-start"
              >
                <span className={`block font-semibold ${selected ? "text-accent" : "text-ink"} ${hidden ? "line-through opacity-60" : ""}`}>
                  {layerLabel(layout, id)}
                </span>
                <span className="block truncate font-mono text-[10px] text-ink-muted">{summary(preset, id, layout)}</span>
              </button>
              <button
                type="button"
                className={btn}
                disabled={!canWrite}
                title={hidden ? "Show layer" : "Hide layer"}
                aria-label={`${hidden ? "Show" : "Hide"} ${layerLabel(layout, id)}`}
                onClick={() =>
                  onPatch({
                    stageLayout: {
                      hiddenLayers: hidden ? layout.hiddenLayers.filter((x) => x !== id) : [...layout.hiddenLayers, id],
                    },
                  })
                }
              >
                {hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                className={btn}
                disabled={!canWrite || i === 0}
                title="Bring forward"
                aria-label={`Bring ${layerLabel(layout, id)} forward`}
                onClick={() => onPatch({ stageLayout: { layerOrder: moveLayer(layout.layerOrder, id, 1) } })}
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                className={btn}
                disabled={!canWrite || i === frontFirst.length - 1}
                title="Send backward"
                aria-label={`Send ${layerLabel(layout, id)} backward`}
                onClick={() => onPatch({ stageLayout: { layerOrder: moveLayer(layout.layerOrder, id, -1) } })}
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              {isAssetLayer(id) && onDeleteAssets && (
                <button
                  type="button"
                  className={btn}
                  disabled={!canWrite}
                  title="Delete from the stage"
                  aria-label={`Delete ${layerLabel(layout, id)}`}
                  onClick={() => onDeleteAssets([id])}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          );
        })}
        <li className="flex items-center gap-2 px-3 py-2 text-ink-muted" title="The lockup and content-source badge always stay on top and in place.">
          <Lock className="h-3.5 w-3.5" />
          <span>Lockup and content-source badge (always on top, fixed)</span>
        </li>
      </ul>
    </div>
  );
}
