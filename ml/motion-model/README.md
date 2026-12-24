# Motion model

Our own network that moves an avatar from a voice: head, torso, brows, eyelids, gaze and cheeks.
Trained from random weights. The plan, the limits and the results are in
[docs/Motion-Model.md](../../docs/Motion-Model.md).

```bash
cd ml/motion-model
python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
python -m pytest -q tests

python -m motion_model.beat data/beat                      # reads 85 GB, keeps about 3 GB; run it again to go on
python -m motion_model.dataset data/beat data/train.npz
python -m motion_model.train data/train.npz data/base.pt --minutes 60
python -m motion_model.evaluate data/train.npz data/base.pt --clips-dir data/beat
python -m motion_model.export data/base.pt data/motion     # motion.onnx and motion-blinks.onnx; --studio for the app (docs/Motion-Model.md)

python -m motion_model.take data/base.pt voice.wav motion.json --seed 1 --head 0.7 --blinks 14
```

`motion.json` is an ordinary animation script: import it in the Motion Capture panel. `--from data/base.pt`
goes on training from a finished network, for a person's own recordings.

| File | What it does |
| --- | --- |
| `channels.py` | The channels, in the studio's names. |
| `audio.py` | What is heard 30 times a second: sound bands, loudness, pitch. |
| `bvh.py` | Head and torso angles from a motion-capture skeleton. |
| `beat.py` | Reads the open recordings one at a time and keeps small numbers only. |
| `dataset.py` | Turns clips into movements, blinks and the person's style; lines the face up with the voice. |
| `model.py` | The network. |
| `train.py` | Training, and going on from a trained network. |
| `take.py` | A voice to an animation script, with strengths, blinks a minute and a take number. |
| `evaluate.py`, `scripts/rules.mjs` | The scores against real people and the studio's rules. |
| `export.py` | ONNX files for the browser, checked against PyTorch. |

Nothing in `data/` is committed.
