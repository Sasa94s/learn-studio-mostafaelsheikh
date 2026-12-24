"""Makes the reaction sounds that come with the studio (docs/Reaction-Sounds.md).

Every sound is a recording of real people from FSD50K (Freesound), and only ones their authors
released under CC0. Each is cut to the reaction itself, brought to an even level and saved as a
small mono MP3 in frontend/public/reactions/, with the list in frontend/src/lib/reactions/sounds.json.

    pip install numpy && python3 scripts/reactions/build.py [folder for the downloads]

Needs ffmpeg. The build stops when a recording is not CC0.
"""
import hashlib
import json
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend/public/reactions"
LIST = ROOT / "frontend/src/lib/reactions/sounds.json"
DATASET = "https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main"
CC0 = "http://creativecommons.org/publicdomain/zero/1.0/"
RATE = 44100

# Freesound id, kind, who, size, label, Arabic label, longest length in seconds.
PICKS = [
    (241539, "laugh", "woman", "small", "Small chuckle", "ضحكة خفيفة", 1.0),
    (241494, "laugh", "woman", "small", "Quick giggle", "كركرة سريعة", 1.0),
    (397673, "laugh", "woman", "small", "Short giggle", "كركرة قصيرة", 1.0),
    (242906, "laugh", "woman", "medium", "Low laugh", "ضحكة هادية", 1.5),
    (343934, "laugh", "woman", "medium", "Laugh", "ضحكة", 1.6),
    (235099, "laugh", "woman", "medium", "Held-back laugh", "ضحكة مكتومة", 1.7),
    (235103, "laugh", "woman", "big", "Real laugh", "ضحكة من القلب", 2.1),
    (344044, "laugh", "woman", "big", "Long laugh", "ضحكة طويلة", 2.1),
    (166141, "laugh", "man", "small", "Quiet laugh", "ضحكة هادية", 1.0),
    (190627, "laugh", "man", "small", "Ha ha ha", "ها ها ها", 1.0),
    (154504, "laugh", "man", "medium", "Laugh", "ضحكة", 1.3),
    (154580, "laugh", "man", "medium", "Warm laugh", "ضحكة دافية", 1.5),
    (154510, "laugh", "man", "medium", "Deep laugh", "ضحكة بصوت تخين", 1.4),
    (154507, "laugh", "man", "big", "Full laugh", "ضحكة كبيرة", 2.0),
    (267159, "laugh", "man", "big", "Long ha ha ha", "ها ها طويلة", 2.9),
    (119459, "laugh", "man", "big", "Can't stop laughing", "مش قادر يبطل ضحك", 5.2),
    (184616, "laugh", "child", "medium", "Child laughs", "ضحكة طفلة", 1.5),
    (430815, "laugh", "child", "medium", "Schoolchildren laugh", "ضحكة تلاميذ", 1.4),
    (371342, "laugh", "child", "big", "Two children laugh", "طفلين بيضحكوا", 3.1),
    (324894, "laugh", "group", "medium", "A few people laugh", "ناس بتضحك", 2.0),
    (431141, "laugh", "group", "big", "Three friends laugh", "تلات صحاب بيضحكوا", 4.1),
    (403058, "laugh", "group", "big", "A room laughs", "الأوضة كلها بتضحك", 4.2),
    (343878, "gasp", "woman", "medium", "Gasp", "شهقة", 0.8),
    (363586, "gasp", "child", "small", "Small gasp", "شهقة صغيرة", 0.8),
    (401333, "gasp", "man", "medium", "Gasp", "شهقة", 0.8),
    (344416, "gasp", "man", "small", "Quick gasp", "شهقة سريعة", 0.6),
    (353924, "gasp", "group", "medium", "A group gasps", "شهقة جماعية", 1.2),
    (333396, "gasp", "group", "small", "Quick group gasp", "شهقة جماعية سريعة", 1.0),
    (242907, "sigh", "woman", "medium", "Long sigh", "تنهيدة طويلة", 1.8),
    (252222, "sigh", "woman", "small", "Heavy sigh", "تنهيدة", 0.9),
    (389651, "sigh", "man", "medium", "Heavy sigh", "تنهيدة تقيلة", 1.7),
    (154453, "sigh", "man", "small", "Sigh", "تنهيدة", 1.2),
    (334061, "sigh", "man", "medium", "Happy sigh", "تنهيدة راحة", 2.0),
    (275808, "think", "man", "small", "Hmm", "همم", 1.6),
    (219768, "think", "woman", "small", "Ahem", "احم", 1.2),
    (399619, "think", "man", "small", "Clears his throat", "بيسلّك صوته", 2.0),
    (353923, "cheer", "group", "big", "Yay!", "هيييه!", 3.2),
    (333405, "cheer", "group", "big", "A crowd cheers", "جمهور بيهلل", 4.8),
    (138113, "cheer", "group", "medium", "Applause", "تصقيف", 5.0),
    (108510, "cheer", "group", "big", "Big applause", "تصقيف كبير", 6.0),
    (61288, "cheer", "group", "small", "Polite applause", "تصقيف مجاملة", 4.0),
    (124996, "aww", "group", "medium", "Aww", "يا حرام", 3.0),
    (416840, "scream", "man", "medium", "Cartoon scream", "صرخة كرتون", 1.2),
    (252226, "body", "woman", "medium", "Yawn", "تثاؤب", 3.0),
    (240139, "body", "man", "medium", "Yawn", "تثاؤب", 3.5),
    (254884, "body", "man", "small", "Sneeze", "عطسة", 1.2),
    (108519, "body", "man", "medium", "Cartoon snore", "شخير كرتون", 3.0),
    # More people who laugh, so two characters never need the same person's laugh.
    (353440, "laugh", "man", "medium", "Bright laugh", "ضحكة عالية", 1.3),
    (381818, "laugh", "man", "medium", "Giggling laugh", "ضحكة مكركرة", 1.3),
    (380100, "laugh", "man", "medium", "Hearty laugh", "هاهاا!", 1.3),
    (433921, "laugh", "woman", "medium", "Clear laugh", "ضحكة صافية", 1.3),
    (93775, "laugh", "woman", "medium", "Rolling laugh", "ضحكة متواصلة", 1.3),
    (119450, "laugh", "woman", "medium", "Short laugh", "ضحكة قصيرة", 1.3),
    (434108, "laugh", "child", "medium", "Boy laughs", "ضحكة ولد", 1.3),
    (135387, "laugh", "child", "medium", "Girl laughs", "ضحكة بنت", 1.3),
]
# How loud the sounding part is, in dBFS. The narrator speaks at about -15, so a reaction never covers a voice.
LEVEL = {"small": -21.0, "medium": -19.0, "big": -17.5}
QUIETER = {"sigh": 4.0, "gasp": 1.0, "think": 1.0, "body": 2.0}
PEAK = -1.5


def fetch(url: str, to: Path) -> Path:
    if not to.exists():
        part = to.with_suffix(".part")
        urllib.request.urlretrieve(url, part)
        part.rename(to)
    return to


def read(path: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-af", "highpass=f=70", "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], check=True, capture_output=True).stdout
    return np.frombuffer(raw, "<f4").astype(np.float64)


def levels(y: np.ndarray, hop: int) -> np.ndarray:
    n = max(1, len(y) // hop)
    return 20 * np.log10(np.sqrt((y[: n * hop].reshape(n, hop) ** 2).mean(axis=1)) + 1e-7)


def cut(y: np.ndarray, longest: float) -> np.ndarray:
    """From the first sound to the last one, ending in a quiet moment when it is too long."""
    hop = RATE // 200
    db = levels(y, hop)
    loud = np.flatnonzero(db > db.max() - 30)
    a = max(0, loud[0] - 3)
    b = min(len(db), loud[-1] + 12)
    fade = 0.06
    most = int(longest * 200)
    if b - a > most:
        smooth = np.convolve(db, np.ones(9) / 9, "same")
        # Among the last third of what may stay, the quietest place is between two breaths.
        lo = a + most * 2 // 3
        b = lo + int(np.argmin(smooth[lo : a + most])) + 2
        fade = 0.12
    y = y[a * hop : b * hop].copy()
    n_in, n_out = int(0.004 * RATE), min(len(y) // 3, int(fade * RATE))
    y[:n_in] *= np.linspace(0, 1, n_in)
    y[-n_out:] *= np.cos(np.linspace(0, np.pi / 2, n_out))
    return y


def even(y: np.ndarray, target: float) -> np.ndarray:
    db = levels(y, RATE // 50)
    active = db[db > db.max() - 20]
    level = 10 * np.log10((10 ** (active / 10)).mean())
    y = y * 10 ** ((target - level) / 20)
    top = 10 ** (PEAK / 20)
    # A soft knee over the few peaks that stick out, instead of turning the whole sound down.
    knee = top * 0.6
    over = np.abs(y) > knee
    y[over] = np.sign(y[over]) * (knee + (top - knee) * np.tanh((np.abs(y[over]) - knee) / (top - knee)))
    return y


def main() -> None:
    cache = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tempfile.mkdtemp())
    cache.mkdir(parents=True, exist_ok=True)
    info = {}
    for split in ("dev", "eval"):
        name = f"{split}_clips_info_FSD50K.json"
        for k, v in json.loads(fetch(f"{DATASET}/metadata/{name}", cache / name).read_text()).items():
            info[k] = (split, v)
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.mp3"):
        old.unlink()
    sounds = []
    for number, kind, who, size, label, arabic, longest in PICKS:
        split, meta = info[str(number)]
        if meta["license"] != CC0:
            sys.exit(f"{number} is not CC0: {meta['license']}")
        wav = fetch(f"{DATASET}/clips/{split}/{number}.wav", cache / f"{number}.wav")
        y = even(cut(read(wav), longest), LEVEL[size] - QUIETER.get(kind, 0))
        file = f"{kind}-{who}-{number}.mp3"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "96k", str(OUT / file)],
            input=y.astype("<f4").tobytes(), check=True,
        )
        sha = hashlib.sha256((OUT / file).read_bytes()).hexdigest()
        sounds.append({"id": f"{kind}-{number}", "kind": kind, "who": who, "size": size, "label": label, "arabic": arabic, "file": file, "sha256": sha, "durationMs": round(len(y) / RATE * 1000), "by": meta["uploader"], "source": f"https://freesound.org/s/{number}/"})
        print(f"{file:34} {sounds[-1]['durationMs']:5} ms  {meta['title']}")
    LIST.write_text(json.dumps(sounds, ensure_ascii=False, indent=1) + "\n")
    credits = "\n".join(f"{s['file']}\n  {s['source']} by {s['by']}\n  SHA-256: {s['sha256']}" for s in sounds)
    (OUT / "NOTICE.txt").write_text(
        "Reaction sounds of Learn Studio: recordings of real people, cut and evened out by scripts/reactions/build.py.\n"
        "Every one was released by its author under CC0 1.0 (public domain, no credit needed):\n"
        "https://creativecommons.org/publicdomain/zero/1.0/\n"
        "Found through FSD50K (Fonseca et al., https://zenodo.org/records/4060432), which keeps each recording's licence.\n\n" + credits + "\n"
    )


if __name__ == "__main__":
    main()
