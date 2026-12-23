/** Particles with no memory: where each one is comes only from its number, the seed and the time. */
import { randomAt } from "./random";

export interface Particle {
  /** Share of the frame's width and height. */
  x: number;
  y: number;
  /** Share of the frame's width. */
  size: number;
  /** Radians. */
  rotation: number;
  /** 0 to 1: how much of its face it shows as it turns (confetti). */
  flip: number;
  opacity: number;
  /** Picks a colour or a shape. */
  variant: number;
}

export interface EmitterOptions {
  type: "confetti" | "dust" | "sparkles";
  seed: number;
  count: number;
  size: number;
  speed: number;
}

const TAU = Math.PI * 2;
const bell = (x: number) => Math.sin(Math.PI * Math.min(1, Math.max(0, x)));

export function particlesAt(o: EmitterOptions, localMs: number): Particle[] {
  const out: Particle[] = [];
  const t = localMs / 1000;
  for (let i = 0; i < o.count; i++) {
    const r = (k: number) => randomAt(o.seed, i * 16 + k);
    if (o.type === "confetti") {
      // Thrown up from both lower corners, then it falls slowly and sways.
      const born = r(0) * 0.5;
      const age = (t - born) * o.speed;
      if (age < 0) continue;
      const left = i % 2 === 0;
      const angle = (left ? -60 : -120) + (r(1) - 0.5) * 44;
      const power = 0.75 + r(2) * 0.75;
      const drag = 1 - Math.exp(-1.9 * age);
      const x = (left ? -0.02 : 1.02) + (Math.cos((angle * Math.PI) / 180) * power * drag) / 1.9 + Math.sin(age * (2 + r(3) * 2) + r(4) * TAU) * 0.012;
      const y = 1.02 + (Math.sin((angle * Math.PI) / 180) * power * 1.9 * drag) / 1.9 + 0.16 * age * age;
      if (y > 1.1) continue;
      out.push({ x, y, size: (0.005 + r(5) * 0.006) * o.size, rotation: r(6) * TAU + age * (r(7) - 0.5) * 10, flip: Math.abs(Math.cos(age * (4 + r(8) * 5) + r(9) * TAU)), opacity: 1, variant: Math.floor(r(10) * 1000) });
    } else if (o.type === "dust") {
      // Each speck lives, fades and is born again somewhere else.
      const life = 5 + r(0) * 6;
      const clock = t * o.speed + r(1) * life;
      const turn = Math.floor(clock / life);
      const p = clock / life - turn;
      const q = (k: number) => randomAt(o.seed ^ (turn + 1), i * 16 + k);
      out.push({ x: q(2) + (q(3) - 0.5) * 0.14 * p + Math.sin(p * TAU + q(4) * TAU) * 0.01, y: q(5) - 0.1 * p, size: (0.0015 + q(6) * 0.004) * o.size, rotation: 0, flip: 1, opacity: bell(p) * (0.25 + 0.5 * q(7)), variant: 0 });
    } else {
      const life = 0.7 + r(0) * 0.9;
      const clock = t * o.speed + r(1) * life;
      const turn = Math.floor(clock / life);
      const p = clock / life - turn;
      const q = (k: number) => randomAt(o.seed ^ (turn + 1), i * 16 + k);
      out.push({ x: q(2), y: q(3), size: (0.006 + q(4) * 0.012) * o.size * bell(p), rotation: q(5) * 0.4, flip: 1, opacity: bell(p), variant: i % 2 });
    }
  }
  return out;
}
