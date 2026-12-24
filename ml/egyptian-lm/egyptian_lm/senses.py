"""The test of reading a word by its meaning: held (with a shadda) or not, and with which vowels.

Arabic writes خصمت, نزل and علم the same whatever they mean, and the narrator cannot tell. Each word
in the studio's list (lib/voice/senses.ts, exported to data/studio/senses.jsonl) comes with an example
sentence per reading. A reader is given the sentence as written and must give back the word as the
narrator needs it.

Two scores:
- per sentence: the share of examples whose word comes out right;
- per word: the share of words whose readings all come out right. A reader that always or never
  holds the letter gets about half the sentences and none of the words, so this one counts.

    python -m egyptian_lm.senses            # the baselines: written as it is, and the studio's rules
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from collections import defaultdict
from pathlib import Path
from typing import Callable, Iterable

from .corpus import DATA, ROOT, read

SHADDA = "\u0651"
Reader = Callable[[list[str]], list[str]]


def examples(data: Path = DATA) -> list[dict]:
    """The studio's own examples: the rules were written for them, so they are a guard, not a test."""
    path = data / "studio" / "senses.jsonl"
    return read(path) if path.exists() else []


def held_out(data: Path = DATA) -> list[dict]:
    """New sentences that no rule was written for and no model is trained on: the real test."""
    return [r for p in sorted((data / "heldout").glob("senses*.jsonl")) for r in read(p)]


def _word_in(said: str, target: dict) -> str | None:
    """The word in a reader's answer that stands where the target is, marks included."""
    bare = lambda w: "".join(c for c in w if not ("\u064b" <= c <= "\u0652"))
    for w in said.split():
        if bare(w).strip("،,.!؟?") == bare(target["word"]):
            return w.strip("،,.!؟?")
    return None


def right(said: str, target: dict) -> bool:
    """Whether the word was read the way the example means. The holding decides; the vowels count
    only where the reader wrote them."""
    w = _word_in(said, target)
    if w is None:
        return False
    if (SHADDA in w) != bool(target["held"]):
        return False
    vowels = lambda s: [c for c in s if "\u064b" <= c <= "\u0652" and c != SHADDA]
    return not target["held"] or not vowels(w) or vowels(w) == vowels(target["spoken"])


def _root(r: dict) -> str:
    """The word both readings share: its three letters, or the word itself."""
    return r["target"].get("root") or r["target"]["word"]


def score(reader: Reader, rows: Iterable[dict]) -> dict:
    rows = list(rows)
    said = reader([r["written"] for r in rows])
    by_word: dict[str, list[bool]] = defaultdict(list)
    for r, s in zip(rows, said):
        by_word[_root(r)].append(right(s, r["target"]))
    held_by_word: dict[str, set[bool]] = defaultdict(set)
    for r in rows:
        held_by_word[_root(r)].add(bool(r["target"]["held"]))
    # Only a word with both readings tests the meaning; one with a single reading (خصمت) tests that
    # nothing is added to it.
    pairs = [w for w, hs in held_by_word.items() if len(hs) == 2]
    flat = [ok for oks in by_word.values() for ok in oks]
    return {
        "sentences": len(flat),
        "words": len(pairs),
        "per_sentence": sum(flat) / len(flat) if flat else 0.0,
        "per_word": sum(all(by_word[w]) for w in pairs) / len(pairs) if pairs else 0.0,
        "single_kept": sum(all(by_word[w]) for w in by_word if w not in pairs),
        "wrong": [r["id"] for r, s in zip(rows, said) if not right(s, r["target"])],
    }


def as_written(lines: list[str]) -> list[str]:
    """The narrator's own reading: no marks added."""
    return lines


def studio_rules(lines: list[str]) -> list[str]:
    """The studio's word rules today (lib/voice/pronunciation.ts), run by node."""
    script = ROOT / "scripts" / "studio_rules.mjs"
    run = subprocess.run(["node", "--no-warnings", str(script)], input=json.dumps(lines), capture_output=True, text=True, check=True)
    return json.loads(run.stdout)


def main() -> int:
    readers = {"as written": as_written}
    if shutil.which("node"):
        readers["studio rules"] = studio_rules
    for title, rows in [("The studio's examples (a guard)", examples()), ("New sentences (the test)", held_out())]:
        if not rows:
            continue
        print(title)
        for name, reader in readers.items():
            s = score(reader, rows)
            print(f"  {name}: {s['per_word']:.0%} of {s['words']} words, {s['per_sentence']:.0%} of {s['sentences']} sentences")
            if name != "as written" and s["wrong"]:
                print("    wrong:", " | ".join(r["written"] for r in rows if r["id"] in s["wrong"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
