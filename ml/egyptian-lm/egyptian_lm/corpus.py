"""The research dataset: lines of Egyptian Arabic, each with how it is said and what it does.

One record per line, in JSON Lines files under data/. data/studio/ is written from the studio's own
files by scripts/export_studio.mjs; data/annotated/ holds the analysis people (and Claude, as a
guess) add on top, by record id. The format is in docs/Egyptian-Language-Model.md#the-record.

    python -m egyptian_lm.corpus            # check every file and print what the dataset holds
"""
from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
LABELS: dict = json.loads((ROOT / "schema" / "labels.json").read_text("utf-8"))

#: Which word wins when two sources label the same thing: what was measured or heard over a guess.
RANK = ["measured", "heard", "approved", "written", "rule", "guess"]
#: Analysis layers and the label list each one takes its values from.
ANALYSIS = {
    "mood": "mood", "beat": "beat", "goal": "goal", "logic": "logic", "gesture": "gesture",
    "to": "to", "manner": "manner", "tension": "tension",
}
CONTEXT = {"audience": "audience", "setting": "setting", "relation": "relation", "register": "register"}
SOURCES = {"heard", "scene", "sense", "lesson", "recording", "dataset"}
#: Text that may be trained on. Anything else stays out of the model's weights.
OPEN_LICENCES = {"own", "CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0", "Apache-2.0", "MIT"}


def read(path: Path) -> list[dict]:
    rows = []
    for n, line in enumerate(path.read_text("utf-8").splitlines(), 1):
        if line.strip():
            try:
                rows.append(json.loads(line))
            except json.JSONDecodeError as e:
                raise ValueError(f"{path.name}:{n}: {e}") from e
    return rows


def problems(r: dict) -> list[str]:
    """What is wrong with one record, in words. Empty when it is fine."""
    out: list[str] = []
    rid = r.get("id") or "?"
    if not isinstance(r.get("id"), str) or not r["id"]:
        out.append("no id")
    if not isinstance(r.get("written"), str) or not r["written"].strip():
        out.append(f"{rid}: no written text")
    if "spoken" in r and r["spoken"] is not None and not isinstance(r["spoken"], str):
        out.append(f"{rid}: spoken must be text or null")
    src = r.get("source") or {}
    if src.get("kind") not in SOURCES:
        out.append(f"{rid}: source.kind must be one of {sorted(SOURCES)}")
    if not src.get("licence"):
        out.append(f"{rid}: no licence")
    certainty = r.get("certainty") or {}
    for layer, value in (r.get("analysis") or {}).items():
        if layer not in ANALYSIS:
            out.append(f"{rid}: unknown analysis layer {layer}")
        elif value not in LABELS[ANALYSIS[layer]]:
            out.append(f"{rid}: {layer} {value!r} is not in labels.json")
        if layer not in certainty:
            out.append(f"{rid}: {layer} has no certainty")
    for key, value in (r.get("context") or {}).items():
        if key in CONTEXT and value not in LABELS[CONTEXT[key]]:
            out.append(f"{rid}: context.{key} {value!r} is not in labels.json")
    for key, how in certainty.items():
        if how not in LABELS["certainty"]:
            out.append(f"{rid}: certainty of {key} {how!r} is not one of {RANK}")
    if r.get("spoken") is not None and "spoken" not in certainty:
        out.append(f"{rid}: spoken has no certainty")
    return out


def _wins(new: str, old: str | None) -> bool:
    return old is None or RANK.index(new) < RANK.index(old)


def merge(base: dict, note: dict) -> dict:
    """Adds an annotation to its record. A label replaces another only when it is surer."""
    out = json.loads(json.dumps(base))
    out.setdefault("analysis", {})
    out.setdefault("context", {})
    out.setdefault("certainty", {})
    for part in ("analysis", "context"):
        for key, value in (note.get(part) or {}).items():
            how = (note.get("certainty") or {}).get(key, "guess")
            if key not in out[part] or _wins(how, out["certainty"].get(key)):
                out[part][key] = value
                out["certainty"][key] = how
    if note.get("by"):
        out.setdefault("annotated_by", []).append(note["by"])
    return out


def load(data: Path = DATA) -> list[dict]:
    """Every record, with its annotations merged in."""
    records: dict[str, dict] = {}
    for path in sorted(data.glob("*/*.jsonl")):
        if path.parent.name == "annotated":
            continue
        for r in read(path):
            if r.get("id") in records:
                raise ValueError(f"{path.name}: {r['id']} appears twice")
            records[r["id"]] = r
    for path in sorted((data / "annotated").glob("*.jsonl")):
        for note in read(path):
            if note.get("id") not in records:
                raise ValueError(f"{path.name}: {note.get('id')} is not in the dataset")
            records[note["id"]] = merge(records[note["id"]], note)
    return list(records.values())


def trainable(r: dict) -> bool:
    """Whether a record's text may go into the model's weights."""
    # A test sentence is never trained on, whatever its licence, or the test would mean nothing.
    return r.get("split") != "test" and (r.get("source") or {}).get("licence") in OPEN_LICENCES


def summary(records: list[dict]) -> str:
    lines = [f"{len(records)} lines, {sum(map(trainable, records))} of them trainable"]
    lines.append(f"  with what the narrator is given: {sum(r.get('spoken') is not None for r in records)}")
    for layer in [*ANALYSIS, *CONTEXT]:
        by = Counter((r.get("certainty") or {}).get(layer) for r in records if layer in (r.get("analysis") or {}) or layer in (r.get("context") or {}))
        if by:
            lines.append(f"  {layer}: " + ", ".join(f"{n} {k}" for k, n in sorted(by.items(), key=lambda kv: RANK.index(kv[0]) if kv[0] in RANK else len(RANK))))
    return "\n".join(lines)


def main() -> int:
    records = load()
    errors = [p for r in records for p in problems(r)]
    print(summary(records))
    for e in errors:
        print("  problem:", e, file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
