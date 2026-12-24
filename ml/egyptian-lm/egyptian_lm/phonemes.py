"""Egyptian sounds from Arabic letters, by rule (rules/phonology.json).

This is the baseline the spoken-form model has to beat, not the answer. Arabic is written without
most of its short vowels, so a word without marks comes out as its consonants and long vowels only:
جميل is "gmiːl", where Cairo says "gamiːl". Where the script has the marks (بِالسَّنْيَة), they are
followed, and the result is whole. Words in Latin letters and digits are left as they are.

    python -m egyptian_lm.phonemes "تلاتة بِالسَّنْيَة"
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

RULES = json.loads((Path(__file__).resolve().parent.parent / "rules" / "phonology.json").read_text("utf-8"))

FATHA, DAMMA, KASRA, SUKUN, SHADDA = "\u064e", "\u064f", "\u0650", "\u0652", "\u0651"
TANWIN = {"\u064b": "an", "\u064c": "un", "\u064d": "in"}
SHORT = {FATHA: "a", DAMMA: "u", KASRA: "i"}
SUN = set(RULES["sun_letters"])
THA_AS_T = re.compile("|".join(RULES["tha_as_t"]))
QAF_KEPT = set(RULES["qaf_kept"])
VOWELS = "aiueoː"

CONSONANT = {
    "ب": "b", "ت": "t", "د": "d", "ك": "k", "ج": "g", "ء": "ʔ", "أ": "ʔ", "إ": "ʔ", "ؤ": "ʔ", "ئ": "ʔ",
    "ف": "f", "س": "s", "ز": "z", "ش": "ʃ", "خ": "x", "غ": "ɣ", "ح": "ħ", "ع": "ʕ", "ه": "h", "م": "m",
    "ن": "n", "ل": "l", "ر": "r", "ط": "tˤ", "ض": "dˤ", "ص": "sˤ", "ذ": "d", "ظ": "dˤ", "ق": "ʔ",
    "چ": "ʒ", "ڤ": "v", "پ": "p",
}
ARTICLE = re.compile(r"^([وفبلك]?)(ال)(?=\w)")
WORD = re.compile(r"[\u0621-\u0652\u0670\u067e\u0686\u06a4]+|[^\s\u0621-\u0652\u0670\u067e\u0686\u06a4]+")


def _sound(letter: str, word: str) -> str:
    if letter == "ث":
        return "t" if THA_AS_T.search(word) else "s"
    if letter == "ق":
        return "q" if word in QAF_KEPT else "ʔ"
    return CONSONANT[letter]


def word_phonemes(word: str) -> str:
    """One Arabic word as phonemes. Unknown short vowels are left out."""
    plain = re.sub(r"[\u064b-\u0652\u0670]", "", word)
    out: list[str] = []
    rest = word
    skip_shadda = False
    m = ARTICLE.match(plain)
    if m:
        # و ف ب ل ك before the article take its i: بالبيت is bil-beːt, والبيت is wil-beːt.
        if m.group(1):
            out.append(_sound(m.group(1), plain) if m.group(1) != "و" else "w")
        out.append("i")
        # Skip the prefix and ال in the marked word too.
        letters = 0
        cut = 0
        for i, ch in enumerate(word):
            if "\u0621" <= ch <= "\u064a" or ch in "چڤپ":
                letters += 1
                if letters > len(m.group(1)) + 2:
                    cut = i
                    break
        rest = word[cut:]
        first = rest[0] if rest else ""
        if first in SUN:
            # ال takes the sound of a sun letter: السيستم is is-siːstim. A written shadda says the same.
            out.append(_sound(first, plain))
            skip_shadda = True
        else:
            out.append("l")
    chars = list(rest)
    i = 0
    while i < len(chars):
        ch = chars[i]
        nxt = chars[i + 1] if i + 1 < len(chars) else ""
        prev = out[-1] if out else ""
        if ch in SHORT:
            out.append(SHORT[ch])
        elif ch in TANWIN:
            out.append(TANWIN[ch])
        elif ch == SHADDA and skip_shadda:
            skip_shadda = False
        elif ch == SHADDA:
            # The consonant before is held: it is said twice.
            for j in range(len(out) - 1, -1, -1):
                if out[j] and out[j][0] not in VOWELS:
                    out.insert(j + 1, out[j])
                    break
        elif ch == SUKUN or ch == "\u0670" or ch == "ـ":
            pass
        elif ch in "اآ":
            if not out:
                # A word that starts with ا starts with a short i: اتنين is itneːn.
                out.append("ʔaː" if ch == "آ" else "i")
            elif prev and prev[-1] not in VOWELS:
                out.append("aː")
            elif prev.endswith("a"):
                out[-1] = prev[:-1] + "aː"
        elif ch == "ى":
            out.append("a")
        elif ch == "ة":
            if not (prev.endswith("a") or prev.endswith("aː")):
                out.append("a")
        elif ch in "وي":
            glide = "w" if ch == "و" else "j"
            long = "uː" if ch == "و" else "iː"
            marked = nxt in SHORT or nxt == SHADDA or nxt == SUKUN
            at_start = i == 0
            after_vowel = bool(prev) and prev[-1] in VOWELS
            if at_start or marked or after_vowel or nxt in "اآة":
                out.append(glide)
            elif prev and prev[-1] not in VOWELS:
                out.append(long)
            else:
                out.append(glide)
        elif ch in CONSONANT or ch == "ث":
            if i > 0:
                skip_shadda = False
            out.append(_sound(ch, plain))
        i += 1
    return "".join(out)


def phonemes(text: str) -> str:
    """A line as phonemes, one word after another. Punctuation, Latin words and digits stay."""
    out = []
    for token in WORD.findall(text):
        out.append(word_phonemes(token) if re.match(r"[\u0621-\u064a]", token) else token)
    return " ".join(t for t in out if t)


if __name__ == "__main__":
    print(phonemes(" ".join(sys.argv[1:])))
