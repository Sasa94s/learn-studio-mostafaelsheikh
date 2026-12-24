import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from egyptian_lm import corpus
from egyptian_lm.phonemes import phonemes, word_phonemes
from egyptian_lm.tokenizer import Tokenizer

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT.parent.parent / "frontend" / "src"
RECORDS = corpus.load()


def test_every_record_is_well_formed():
    assert RECORDS, "the dataset is empty"
    assert [p for r in RECORDS for p in corpus.problems(r)] == []


def test_every_mistake_mostafa_heard_is_in_the_dataset_with_its_cure():
    heard = [r for r in RECORDS if r["source"]["kind"] == "heard"]
    assert len(heard) >= 4
    for r in heard:
        assert r["spoken"] and r["wrong"]["heard"] and r["wrong"]["right"]
        assert r["certainty"]["spoken"] in ("heard", "measured")


def test_accepted_lines_keep_how_they_were_said():
    approved = [r for r in RECORDS if r.get("certainty", {}).get("spoken") == "approved"]
    assert len(approved) >= 23
    for r in approved:
        assert {"pace", "pauses", "range", "pitch", "voice", "seed"} <= set(r["delivery"])
    # The cure of بالثانية is what the narrator is given in the accepted scene.
    assert any("بِالسَّنْيَة" in r["spoken"] for r in approved)


def test_a_guess_never_replaces_what_the_author_wrote():
    base = {"id": "x", "analysis": {"mood": "happy"}, "certainty": {"mood": "written"}}
    note = {"id": "x", "analysis": {"mood": "sad", "goal": "ask"}, "certainty": {"mood": "guess", "goal": "guess"}}
    merged = corpus.merge(base, note)
    assert merged["analysis"] == {"mood": "happy", "goal": "ask"}
    heard = corpus.merge(merged, {"id": "x", "analysis": {"mood": "sad"}, "certainty": {"mood": "heard"}, "by": "mostafa"})
    assert heard["analysis"]["mood"] == "sad" and heard["annotated_by"] == ["mostafa"]


def test_unknown_labels_and_missing_certainty_are_caught():
    bad = {"id": "x", "written": "أهلا", "source": {"kind": "scene", "licence": "own"}, "analysis": {"mood": "hungry", "goal": "ask"}, "certainty": {"mood": "guess"}}
    found = " ".join(corpus.problems(bad))
    assert "hungry" in found and "goal has no certainty" in found


def test_text_under_a_non_commercial_licence_is_never_trained_on():
    assert not corpus.trainable({"source": {"licence": "CC-BY-NC-4.0"}})
    assert corpus.trainable({"source": {"licence": "own"}})


def _studio_union(name: str) -> set[str]:
    text = (FRONTEND / "types" / "skit.ts").read_text("utf-8")
    m = re.search(rf"export type {name} =([^;]+);", text)
    return set(re.findall(r'"([^"]+)"', m.group(1)))


@pytest.mark.skipif(not (FRONTEND / "types" / "skit.ts").exists(), reason="acted scenes are not on this branch")
def test_labels_plug_into_the_studio():
    for layer, union in [("mood", "SkitEmotion"), ("beat", "SkitBeat"), ("gesture", "SkitGesture")]:
        used = {v["studio"] for v in corpus.LABELS[layer].values()}
        assert used <= _studio_union(union), layer
        assert _studio_union(union) <= used, f"a {union} value has no label"


@pytest.mark.skipif(not (FRONTEND / "lib" / "voice" / "pronunciation.ts").exists() or not shutil.which("node"), reason="needs node and the studio's pronunciation rules")
def test_the_studio_export_is_up_to_date():
    run = subprocess.run(["node", str(ROOT / "scripts" / "export_studio.mjs"), "--check"], capture_output=True, text=True)
    assert run.returncode == 0, run.stderr


@pytest.mark.parametrize(
    "written, sounds",
    [
        ("بِالسَّنْيَة", "bissanja"),
        ("بيخَزِّن", "biːxazzin"),
        ("السيستم", "issiːstm"),
        ("الجمل", "ilgml"),
        ("الوقت", "ilwʔt"),
        ("كثير", "ktiːr"),
        ("مثلا", "mslaː"),
        ("اتنين", "itniːn"),
        ("ساعة", "saːʕa"),
    ],
)
def test_rule_sounds(written, sounds):
    assert word_phonemes(written) == sounds


def test_latin_words_and_digits_stay():
    assert phonemes("خَزِّن الوقت بـ UTC") == "xazzin ilwʔt b UTC"


def test_every_rule_names_how_sure_it_is():
    rules = json.loads((ROOT / "rules" / "phonology.json").read_text("utf-8"))["rules"]
    assert all(r["certainty"] in corpus.LABELS["certainty"] for r in rules)
    assert len({r["id"] for r in rules}) == len(rules)


def test_tokenizer_learns_and_gives_the_text_back():
    texts = [r["written"] for r in RECORDS] * 2
    tok = Tokenizer.train(texts, size=400)
    line = "عشان كده السيستم بيخزن اللحظة بتوقيت واحد"
    assert tok.decode(tok.encode(line)) == line
    assert len(tok.encode(line)) < len(line.replace(" ", ""))


# ---------------------------------------------------------------- reading a word by its meaning

from egyptian_lm import senses  # noqa: E402

SENSES = corpus.read(ROOT / "tests" / "fixtures" / "senses.jsonl")


def test_always_or_never_holding_gets_no_word_right():
    never = senses.score(senses.as_written, SENSES)
    always = senses.score(lambda lines: [l.replace(r["target"]["word"], r["target"]["word"][0] + r["target"]["word"][1] + "\u0651" + r["target"]["word"][2:], 1) for l, r in zip(lines, SENSES)], SENSES)
    assert never["per_word"] == 0 and always["per_word"] == 0
    assert never["single_kept"] == 2, "خصمت and خصم keep no shadda"


def test_the_right_readings_score_everything():
    perfect = senses.score(lambda lines: [r["spoken"] for r in SENSES], SENSES)
    assert perfect["per_word"] == 1 and perfect["per_sentence"] == 1 and perfect["wrong"] == []


def test_a_held_word_with_the_wrong_vowels_is_wrong():
    target = {"word": "نزل", "spoken": "نَزِّل", "held": True}
    assert senses.right("نَزِّل البرنامج", target)
    assert senses.right("نزّل البرنامج", target)
    assert not senses.right("نُزِّل البرنامج", target)
    assert not senses.right("نزل البرنامج", target)


@pytest.mark.skipif(not (FRONTEND / "lib" / "voice" / "pronunciation.ts").exists() or not shutil.which("node"), reason="needs node and the studio's rules")
def test_the_studio_rules_can_be_scored():
    s = senses.score(senses.studio_rules, SENSES)
    assert s["sentences"] == len(SENSES)


def test_test_sentences_are_never_trained_on_and_not_in_the_studio_list():
    test = senses.held_out()
    assert test and all(r["split"] == "test" and not corpus.trainable(r) for r in test)
    studio = {r["written"] for r in senses.examples()}
    assert not studio & {r["written"] for r in test}, "a test sentence was put in senses.ts: write a new one in its place"
    assert all(corpus.problems(r) == [] for r in test)
