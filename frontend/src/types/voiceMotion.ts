/** How the presenter's head, torso, brows and eyes move with the voice. See docs/Motion-Model.md. */

/** "model" is Learn Studio's own motion model; "simple" is a quiet sway with no model. */
export type MotionSource = "model" | "simple";

/** How much each part moves; 1 is the studio's usual presenter, 0 is still. */
export interface MotionAmounts {
  head: number;
  body: number;
  brow: number;
  eyes: number;
}

/** What an avatar brings to every scene. Its blinks a minute are in its motion style. */
export interface AvatarVoiceMotion extends MotionAmounts {
  source: MotionSource;
}

export interface VoiceMotionSettings extends AvatarVoiceMotion {
  /** Blinks a minute. */
  blinks: number;
  /** The same voice can be said with many movements; another number is another of them. */
  take: number;
}

/** The movement of each acting clip that uses the model, by clip id. It starts where the clip does. */
export type Motions = ReadonlyMap<string, Omit<VoiceMotion, "startMs">>;

/** The movement of one stretch of the timeline, worked out from its voice. */
export interface VoiceMotion {
  startMs: number;
  fps: number;
  /** One row for each move of the network (network.json), in the studio's units: radians, and 0 to 1 for the face. */
  moves: ArrayLike<number>[];
  /** How shut the eyes are. */
  lids: ArrayLike<number>;
}
