"""Our own tokenizer for Egyptian Arabic, learned from our text by byte-pair merges.

A ready-made tokenizer cuts Egyptian words in the places formal Arabic text taught it, so بيخزّن and
هنغيّرها come out in odd pieces. This one starts from single letters (marks included) and joins the
pairs that come together most often in our own lines, so the prefixes بـ هـ حـ and the endings ها ش
become pieces of their own as soon as there is enough text. It is the first layer every model here
shares.

    python -m egyptian_lm.tokenizer data/tokenizer.json --size 2000
"""
from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

SPECIAL = ["<pad>", "<unk>", "<s>", "</s>", "<sep>"]
#: Marks the start of a word, so a piece knows whether it begins one (as in SentencePiece).
SPACE = "▁"


def _words(texts):
    counts: Counter[tuple[str, ...]] = Counter()
    for t in texts:
        for w in t.split():
            counts[tuple(SPACE + w)] += 1
    return counts


class Tokenizer:
    def __init__(self, merges: list[tuple[str, str]], vocab: list[str]):
        self.merges = merges
        self.rank = {pair: i for i, pair in enumerate(merges)}
        self.vocab = vocab
        self.ids = {p: i for i, p in enumerate(vocab)}

    @classmethod
    def train(cls, texts, size: int = 2000) -> "Tokenizer":
        words = _words(texts)
        letters = sorted({c for w in words for c in w})
        vocab = SPECIAL + letters
        merges: list[tuple[str, str]] = []
        while len(vocab) < size:
            pairs: Counter[tuple[str, str]] = Counter()
            for w, n in words.items():
                for a, b in zip(w, w[1:]):
                    pairs[(a, b)] += n
            if not pairs:
                break
            (a, b), n = max(pairs.items(), key=lambda kv: (kv[1], kv[0]))
            if n < 2:
                break
            merges.append((a, b))
            vocab.append(a + b)
            joined = {}
            for w, c in words.items():
                out, i = [], 0
                while i < len(w):
                    if i + 1 < len(w) and w[i] == a and w[i + 1] == b:
                        out.append(a + b)
                        i += 2
                    else:
                        out.append(w[i])
                        i += 1
                joined[tuple(out)] = joined.get(tuple(out), 0) + c
            words = Counter(joined)
        return cls(merges, vocab)

    def pieces(self, text: str) -> list[str]:
        out: list[str] = []
        for w in text.split():
            parts = list(SPACE + w)
            while len(parts) > 1:
                ranked = [(self.rank.get((a, b), 1 << 30), i) for i, (a, b) in enumerate(zip(parts, parts[1:]))]
                best, i = min(ranked)
                if best == 1 << 30:
                    break
                parts[i : i + 2] = [parts[i] + parts[i + 1]]
            out.extend(parts)
        return out

    def encode(self, text: str) -> list[int]:
        unk = self.ids["<unk>"]
        return [self.ids.get(p, unk) for p in self.pieces(text)]

    def decode(self, ids: list[int]) -> str:
        text = "".join(self.vocab[i] for i in ids if self.vocab[i] not in SPECIAL)
        return text.replace(SPACE, " ").strip()

    def save(self, path: Path) -> None:
        path.write_text(json.dumps({"merges": self.merges, "vocab": self.vocab}, ensure_ascii=False), "utf-8")

    @classmethod
    def load(cls, path: Path) -> "Tokenizer":
        j = json.loads(path.read_text("utf-8"))
        return cls([tuple(m) for m in j["merges"]], j["vocab"])


def main() -> None:
    from .corpus import load, trainable

    ap = argparse.ArgumentParser()
    ap.add_argument("out", type=Path)
    ap.add_argument("--size", type=int, default=2000)
    a = ap.parse_args()
    texts = []
    for r in filter(trainable, load()):
        texts.append(r["written"])
        if r.get("spoken"):
            texts.append(r["spoken"])
    tok = Tokenizer.train(texts, a.size)
    tok.save(a.out)
    print(f"{len(tok.vocab)} pieces from {len(texts)} lines")


if __name__ == "__main__":
    main()
