/**
 * An acted scene: people on stage who play a short situation and get a piece of knowledge across
 * through it. It is kept on the timeline's scene (`Scene.skit`); the lines, the cast and the
 * choices here are the source, and the scene's captions, markers, camera and card are made from
 * them (lib/skits/scene.ts). See docs/Acted-Scenes.md.
 */
import type { AvatarTrackData, CameraState, TalkStyle, VisemePoint } from "./cinema";

/** What a line does in the scene. explain and point are told slowly; the others are acted. point and recap close the scene. */
export type SkitBeat = "setup" | "problem" | "joke" | "reaction" | "turn" | "explain" | "point" | "recap";

export type SkitEmotion = "calm" | "happy" | "laughing" | "surprised" | "confused" | "thinking" | "annoyed" | "worried" | "sad" | "proud";

export type SkitGesture = "auto" | "still" | "open" | "point" | "finger" | "shrug" | "think" | "hips" | "facepalm" | "wave" | "count" | "stop" | "crossed" | "heart" | "wide";

export type SkitAudience = "kids" | "teens" | "adults";
/** together: everyone in one place. split: each half of the frame is a place of its own, as in a phone call. */
export type SkitLayout = "together" | "split";
/** wide: the whole scene all the time. follow: slides to whoever speaks. cuts: film shots, with a close-up on the joke. */
export type SkitCamera = "wide" | "follow" | "cuts";
/** studio is the preset's own background. */
export type SkitPlace = "studio" | "home" | "office" | "cafe" | "classroom" | "street" | "servers" | "court" | "clinic";

export type LookAge = "child" | "teen" | "adult" | "elder";
export type LookBuild = "slim" | "medium" | "broad";
export type LookHair = "none" | "short" | "side" | "curly" | "spiky" | "long" | "bun" | "ponytail";
export type LookHead = "none" | "hijab" | "taqiyah" | "ghutra" | "turban" | "cap" | "hat" | "helmet";
export type LookBeard = "none" | "stubble" | "moustache" | "beard";
export type LookOutfit = "tshirt" | "shirt" | "suit" | "hoodie" | "galabeya" | "abaya" | "dress" | "apron" | "coat" | "robe" | "overalls";
export type LookProp = "none" | "phone" | "cup" | "book" | "magnifier" | "gavel" | "tray" | "clipboard";

/** How a drawn character looks. Colors are ids from lib/skits/looks.ts, never free values, so no neon comes in. */
export interface CharacterLook {
  age: LookAge;
  build: LookBuild;
  skin: number;
  hair: LookHair;
  hairColor: string;
  head: LookHead;
  headColor: string;
  beard: LookBeard;
  glasses: boolean;
  lashes: boolean;
  outfit: LookOutfit;
  color: string;
  color2: string;
  prop: LookProp;
}

export interface SkitVoice {
  /** A voice installed in the voice engine. Missing: the lesson's own narrator. */
  engine?: string;
  /** Semitones over or under it, so one voice can play several people. */
  pitch: number;
  /** 1 is the narrator's pace. */
  pace: number;
}

export interface SkitMember {
  id: string;
  name: string;
  /** Missing: the presenter on the stage plays this part. */
  look?: CharacterLook;
  /**
   * The presenter's part is played by the avatar on the stage as it is. Missing: by their Cartoon
   * version, which moves its lips, face and hands. A real person's photo is never made to talk.
   */
  asOnStage?: true;
  /** How much they move: 0 quiet, 1 lively. */
  energy: number;
  /** The presenter's acting style. Drawn characters act by the mood and the gesture of each line. */
  style: TalkStyle;
  voice: SkitVoice;
}

export interface SkitLine {
  id: string;
  /** The member who says it. */
  who: string;
  text: string;
  beat: SkitBeat;
  emotion: SkitEmotion;
  gesture: SkitGesture;
  /** Whom it is said to: the others in the scene, or the viewer. */
  to: "partner" | "viewer";
  /** Quiet after the line. */
  pauseMs: number;
  /** The sound people make in that quiet: an id from lib/reactions, or none. Missing: it follows the script. */
  sound?: string;
}

export interface SkitListening {
  /** Who listens while somebody else speaks. */
  who: string[];
  /** How often they look back at the camera, and how often they nod: 0 never, 1 whenever there is time. */
  camera: number;
  nods: number;
}

export interface Skit {
  version: 1;
  templateId: string;
  audience: SkitAudience;
  layout: SkitLayout;
  place: SkitPlace;
  /** The other half's place in a split scene. */
  place2: SkitPlace;
  camera: SkitCamera;
  /** Names over the captions. */
  names: boolean;
  /** Missing: people laugh, gasp and sigh out loud. */
  sounds?: false;
  /** Shows the information on a card while it is said. */
  card: boolean;
  /** The pace of the explanation and the information, against the acting: 0.8 is slower, told and not acted. */
  tellPace: number;
  /** exciting: the information and what comes back of it are said to win the viewer over. calm: as the rest. */
  ending: "exciting" | "calm";
  /** "Look at the zoomed character": these people turn their heads to whoever the camera goes to. Missing: off. */
  lookAtZoom?: string[];
  /** "Listen to the speaker": how those who are silent listen. Missing: off. */
  listen?: SkitListening;
  /** The information this scene is for, in one or two sentences. */
  point: string;
  /** From left to right. */
  cast: SkitMember[];
  lines: SkitLine[];
}

// ------------------------------------------------------------------ ready to draw

/** A line with its place in time, in ms from the start of the project. */
export interface TimedSkitLine extends SkitLine {
  startMs: number;
  /** The end of the speech; the pause comes after it. */
  endMs: number;
  visemes: VisemePoint[];
}

/** An acted scene in the project manifest. */
export interface ManifestSkit extends Omit<Skit, "lines"> {
  lines: TimedSkitLine[];
  endMs: number;
  /** How the presenter acts, when they have a part. */
  presenter?: { memberId: string; data: AvatarTrackData };
}

export interface FacePose {
  /** Eyes: 0 shut, 1 usual, more is wide. */
  eyes: number;
  /** Where they look, -1 to 1: to the right of the frame, and up. */
  lookX: number;
  lookY: number;
  /** Brows: how high, how much the inner ends come down (anger) or go up (worry), and how uneven. */
  brow: number;
  browIn: number;
  browSkew: number;
  /** -1 sad to 1 a wide smile. */
  smile: number;
  /** The mouth: how open, and how round. */
  open: number;
  round: number;
  /** Letters that need more than an opening, 0 to 1: lips pressed (ب), teeth on the lower lip (ف), teeth together (س). */
  press: number;
  bite: number;
  teeth: number;
  /** Eyes squeezed by a laugh. */
  squint: number;
  blush: number;
  sweat: number;
}

export type SkitHand = "rest" | "open" | "point" | "finger" | "palm" | "fist" | "count";

export interface HandPlace {
  /** In hundredths of an adult's height, from between the feet: right of the frame and up. */
  x: number;
  y: number;
  shape: SkitHand;
}

/** A drawn character at one moment. */
export interface FigurePose {
  face: FacePose;
  /** Which way the face is turned: -1 left, 1 right. */
  turn: number;
  /** Radians, clockwise. */
  tilt: number;
  nod: number;
  lean: number;
  /** Up and down, in hundredths of the height. */
  bob: number;
  shoulders: number;
  /** The side of the hand nearer to the other person; what they hold is in the other one. */
  near: 1 | -1;
  left: HandPlace;
  right: HandPlace;
}

export interface SkitState {
  members: { id: string; pose: FigurePose; opacity: number }[];
  /** Who speaks now. */
  speaker: string | null;
  /** The information card: 0 away, 1 fully there, and who says it. */
  card: { text: string; show: number; who: string } | null;
  camera: CameraState;
}
