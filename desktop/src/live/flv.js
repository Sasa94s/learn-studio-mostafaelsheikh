"use strict";

// FLV tag bodies for H.264 and AAC, the payloads of RTMP video and audio messages.

const FRAME_KEY = 0x17; // key frame, AVC
const FRAME_INTER = 0x27; // inter frame, AVC
const AAC = 0xaf; // AAC; the rate and channels here are fixed by the FLV format, the real ones are in the config

/** The decoder configuration (avcC box contents, from the encoder's description). */
function videoConfig(avcC) {
  return Buffer.concat([Buffer.from([FRAME_KEY, 0, 0, 0, 0]), avcC]);
}

/** One picture, its NAL units length-prefixed. The live encoder makes no B-frames, so the composition offset is 0. */
function videoFrame(data, isKey) {
  return Buffer.concat([Buffer.from([isKey ? FRAME_KEY : FRAME_INTER, 1, 0, 0, 0]), data]);
}

/** AudioSpecificConfig. */
function audioConfig(asc) {
  return Buffer.concat([Buffer.from([AAC, 0]), asc]);
}

function audioFrame(data) {
  return Buffer.concat([Buffer.from([AAC, 1]), data]);
}

module.exports = { videoConfig, videoFrame, audioConfig, audioFrame };
