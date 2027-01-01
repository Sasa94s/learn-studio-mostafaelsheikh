"use strict";

/**
 * A screen made in the page: a moving picture and, when it is asked for, a tone as the computer's sound. The tests never
 * capture the real screen. `window.testScreen` lists what was shared, and can make it black or refuse it.
 */
function install() {
  const devices = navigator.mediaDevices;
  if (!devices || window.testScreen) return;
  const test = (window.testScreen = { shares: [], black: false, refuse: false });
  devices.getDisplayMedia = async (wanted) => {
    if (test.refuse) throw new DOMException("Permission denied", "NotAllowedError");
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [1280, 720];
    const ctx = canvas.getContext("2d");
    let n = 0;
    const draw = () => {
      ctx.fillStyle = test.black ? "#000" : "#245";
      ctx.fillRect(0, 0, 1280, 720);
      if (test.black) return;
      ctx.fillStyle = "#fff";
      ctx.fillRect((n++ * 20) % 1180, 300, 100, 100);
      ctx.font = "64px sans-serif";
      ctx.fillText(`Shared screen ${test.shares.length}`, 60, 120);
    };
    draw();
    const stream = canvas.captureStream(15);
    setInterval(draw, 66);
    if (wanted.audio) {
      const audio = new AudioContext();
      const out = audio.createMediaStreamDestination();
      const tone = new OscillatorNode(audio, { frequency: 330 });
      tone.connect(new GainNode(audio, { gain: 0.2 })).connect(out);
      tone.start();
      stream.addTrack(out.stream.getAudioTracks()[0]);
    }
    test.shares.push(stream);
    draw();
    return stream;
  };
}

/** Gives the page this screen, now and after it is loaded again. */
async function useTestScreen(page) {
  await page.addInitScript(install);
  await page.evaluate(install);
}

module.exports = { useTestScreen };
