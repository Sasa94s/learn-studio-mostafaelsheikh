/** Types for TalkingHead 1.8 (MIT, ships plain JS). Only the parts the motion preview uses. */
declare module "@met4citizen/talkinghead" {
  export interface TalkingHeadSpeakAudio {
    audio?: AudioBuffer;
    words?: string[];
    wtimes?: number[];
    wdurations?: number[];
    visemes?: string[];
    vtimes?: number[];
    vdurations?: number[];
    markers?: (() => void)[];
    mtimes?: number[];
  }
  export class TalkingHead {
    constructor(node: HTMLElement, opt?: Record<string, unknown>);
    audioCtx: AudioContext;
    showAvatar(avatar: { url: string; body?: "M" | "F"; avatarMood?: string; lipsyncLang?: string }, onprogress?: (ev: ProgressEvent) => void): Promise<void>;
    speakAudio(r: TalkingHeadSpeakAudio, opt?: Record<string, unknown> | null): void;
    setMood(mood: string): void;
    playGesture(name: string, dur?: number, mirror?: boolean, ms?: number): void;
    stopGesture(ms?: number): void;
    lookAt(x: number, y: number, t: number): void;
    lookAtCamera(t: number): void;
    stopSpeaking(): void;
    /** Holds a morph target (or headRotateX, bodyRotateY, handFistLeft, ...) at a value; null lets go. */
    setFixedValue(mt: string, v: number | null, ms?: number): void;
    start(): void;
    stop(): void;
  }
}
