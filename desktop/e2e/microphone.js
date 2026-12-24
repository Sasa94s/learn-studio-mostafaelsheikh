"use strict";

/**
 * A microphone made in the page: one second of quiet and two of a tone, three tones, over and over. The tests never open a
 * device for sound. Chromium's own fake microphone is not enough on a Mac, where its sound process may not read a file.
 */
function install() {
  const devices = navigator.mediaDevices;
  if (!devices || devices.madeHere) return;
  devices.madeHere = true;
  const real = devices.getUserMedia.bind(devices);
  let context;
  let voice;
  const microphone = () => {
    if (!context) {
      context = new AudioContext({ sampleRate: 48000 });
      voice = context.createBuffer(1, 9 * 48000, 48000);
      const samples = voice.getChannelData(0);
      [440, 660, 880].forEach((hz, i) => {
        for (let n = 0; n < 2 * 48000; n++) samples[(i * 3 + 1) * 48000 + n] = Math.sin((2 * Math.PI * hz * n) / 48000) * 0.25;
      });
    }
    const out = context.createMediaStreamDestination();
    const source = context.createBufferSource();
    source.buffer = voice;
    source.loop = true;
    source.connect(out);
    source.start();
    return out.stream.getAudioTracks()[0];
  };
  devices.getUserMedia = async (wanted) => {
    if (!wanted?.audio) return real(wanted);
    const pictures = wanted.video ? (await real({ video: wanted.video, audio: false })).getTracks() : [];
    return new MediaStream([...pictures, microphone()]);
  };
}

/** Gives the page this microphone, now and after it is loaded again. */
async function useTestMicrophone(page) {
  await page.addInitScript(install);
  await page.evaluate(install);
}

module.exports = { useTestMicrophone };
