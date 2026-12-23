/**
 * Loads every module that registers clip kinds, so a timeline is cleaned the same way
 * wherever it is opened. A feature that adds a clip kind adds one import line here.
 */
import "./registry";
import "@/lib/annotations/timeline";
import "@/lib/motion/timeline";
import "@/lib/cursor/timeline";
import "@/lib/interactive/timeline";
import "@/lib/media/timelineClips";
import "@/lib/audio/timelineAudio";
import "@/lib/captions/timeline";
import "@/lib/avatars/performance";
import "@/lib/cinema/timeline";
