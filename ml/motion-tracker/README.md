# Motion tracker

Our own face tracker, trained from random weights on drawn faces. The plan, the goals and the
results are in [docs/Motion-Tracker-Model.md](../../docs/Motion-Tracker-Model.md).

```bash
cd ml/motion-tracker
python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
python -m pytest -q tests

python -m tracker.data data/train --count 60000 --seed 1   # 128 x 128 pictures, about 3 GB
python -m tracker.data data/test --count 2000 --seed 2     # never used in training
python -m tracker.train data/train data/face.pt --minutes 35
python -m tracker.train data/train data/steady.pt --start data/face.pt --pairs 12 --batch 64 --lr 1.5e-3 --minutes 90
python -m tracker.predict data/face.pt data/test data/ours.npz
python -m tracker.export data/face.pt data/face.onnx
```

To compare with MediaPipe on the same pictures (`pip install mediapipe` first; its model file comes
from `npm run models:fetch:capture` in `frontend/`):

```bash
# The same faces at 384 x 384, so MediaPipe gets the detail it has with a real camera.
python -m tracker.data data/test384 --count 2000 --seed 2 --size 384
python -m tracker.baseline_mediapipe ../../frontend/public/vendor/mediapipe/models/face_landmarker.task data/test384 data/mediapipe.npz
python -m tracker.evaluate data/test ours=data/ours.npz mediapipe=data/mediapipe.npz
```

To score both on real photos (the [300-W](https://ibug.doc.ic.ac.uk/resources/300-W/) test set, for research
only, downloaded by you), to train the face finder, and to measure steadiness on a recording:

```bash
python -m tracker.realphotos <300W folder> data/face.onnx <face_landmarker.task>
python -m tracker.data data/scenes --count 50000 --seed 3 --scenes --size 192
python -m tracker.finder data/scenes data/finder.pt --minutes 50 --batch 64   # also writes finder.onnx
python -m tracker.finder_test data/finder.onnx --photos <300W folder>
python -m tracker.recording <video> data/face.onnx data/finder.onnx <face_landmarker.task>
```

To build the optional page for marking by hand, which tests both on a real recording, and check it with a drawn video:

```bash
cd realtest && npm install && npm test
node build.mjs ../data/face.onnx ../../../frontend/public/vendor/mediapipe/models/face_landmarker.task ../data/motion-test.html
cd .. && python -m tracker.talking data/talk.webm --still 3
node realtest/check.mjs data/motion-test.html data/talk.webm   # needs Playwright
```

The 3D head (33 MB) is downloaded once into `~/.cache/motion-tracker` and checked by SHA-256.
Set `MOTION_TRACKER_DATA` to keep it elsewhere. Training uses the Apple GPU when there is one.

| File | What it does |
| --- | --- |
| `tracker/labels.py` | The shape names, in the app's spelling, and how each maps to the 3D head. |
| `tracker/head.py` | The 3D head: person, expression, gaze. |
| `tracker/render.py` | A small CPU renderer. |
| `tracker/synth.py` | A random person, light, camera and expression to one picture with exact labels. |
| `tracker/data.py` | Draws a set with all cores. |
| `tracker/model.py`, `train.py` | The network and its training. |
| `tracker/predict.py`, `baseline_mediapipe.py`, `evaluate.py` | Answers of each tracker, and their scores. |
| `tracker/realphotos.py`, `recording.py` | The real test: photos with known points, and steadiness on a recording. |
| `tracker/finder.py`, `finder_pick.py`, `finder_test.py` | The face finder, how its answer is read, and its scores. |
| `tracker/talking.py` | A short drawn video with true points, to check the test page. |
| `realtest/` | The offline page that compares both trackers on a real recording. |
| `tracker/export.py` | The ONNX file for the app. |
