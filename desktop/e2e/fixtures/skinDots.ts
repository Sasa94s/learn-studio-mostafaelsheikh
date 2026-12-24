/**
 * Finds spots where something inside the head shows through the skin of the 3D cartoon. Runs in the
 * page of the real app (e2e/face.e2e.js), because it needs a real graphics card.
 *
 * The skin is painted green and what lies inside the head red, and each picture is drawn twice: with
 * the inside and without it. A red spot with skin on both sides, where the skin alone is whole, is a fault.
 */
import * as THREE from "three";
import { RigPlayer } from "@/lib/avatars/rigPlayer";
import { MOUTH_SHAPES } from "@/lib/cinema/lips";

const SIZE = 900;
const INSIDE = /mouth|teeth|tongue|neck/i;

/** Whole skin for this many pixels around. Closer to the open mouth or an eye, the inside may be seen. */
const EDGE = 8;
function farFromEdge(whole: (x: number, y: number) => boolean, x: number, y: number): boolean {
  for (let dy = -EDGE; dy <= EDGE; dy += 2) for (let dx = -EDGE; dx <= EDGE; dx += 2) if (!whole(x + dx, y + dy)) return false;
  return true;
}

export interface Dots {
  renderer: string;
  pictures: number;
  skin: number;
  /** "shape at degrees": how many spots. */
  dots: Record<string, number>;
}

export async function skinDots(model: Blob, degrees: number[], keepOffset = true): Promise<Dots> {
  const player = await RigPlayer.load(model, SIZE, SIZE);
  const inner: THREE.Mesh[] = [];
  let skin = 0;
  player.rig.root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const old = mesh.material as THREE.Material;
    const lining = old.side === THREE.BackSide;
    const isSkin = !lining && old.name === "face";
    if (isSkin) skin++;
    mesh.visible = isSkin;
    if (lining || INSIDE.test(old.name)) inner.push(mesh);
    mesh.material = new THREE.MeshBasicMaterial({
      color: isSkin ? 0x00ff00 : 0xff0000, toneMapped: false, side: old.side,
      polygonOffset: keepOffset && old.polygonOffset, polygonOffsetFactor: old.polygonOffsetFactor, polygonOffsetUnits: old.polygonOffsetUnits,
    });
  });
  const canvas = Object.assign(document.createElement("canvas"), { width: SIZE, height: SIZE });
  const x = canvas.getContext("2d", { willReadFrequently: true })!;
  const draw = (frame: Record<string, number>, inside: boolean) => {
    for (const m of inner) m.visible = inside;
    x.clearRect(0, 0, SIZE, SIZE);
    x.drawImage(player.render(frame, "face"), 0, 0);
    const d = x.getImageData(0, 0, SIZE, SIZE).data;
    return (X: number, Y: number) => d[4 * (Y * SIZE + X)] < 5 && d[4 * (Y * SIZE + X) + 3] > 250;
  };
  const out: Dots = { renderer: "", pictures: 0, skin, dots: {} };
  for (const [name, shape] of Object.entries(MOUTH_SHAPES)) {
    for (const deg of degrees) {
      const frame: Record<string, number> = { "head.yaw": (deg * Math.PI) / 180 };
      for (const [k, v] of Object.entries(shape)) {
        for (const part of k.endsWith("Both") ? [k.replace(/Both$/, "Left"), k.replace(/Both$/, "Right")] : [k]) frame[`face.${part}`] = v as number;
      }
      const whole = draw(frame, false);
      const real = draw(frame, true);
      let n = 0;
      for (let Y = EDGE; Y < SIZE - EDGE; Y++) {
        for (let X = EDGE; X < SIZE - EDGE; X++) {
          if (!real(X, Y) && farFromEdge(whole, X, Y) && [-1, 0, 1].every((dy) => real(X - 2, Y + dy) && real(X + 2, Y + dy))) n++;
        }
      }
      out.pictures++;
      if (n) out.dots[`${name} at ${deg}`] = n;
    }
  }
  const gl = (player.canvas as HTMLCanvasElement).getContext("webgl2");
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  out.renderer = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  player.dispose();
  return out;
}

(globalThis as unknown as { skinDots: typeof skinDots }).skinDots = skinDots;
