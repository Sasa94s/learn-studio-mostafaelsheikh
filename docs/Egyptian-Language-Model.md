# Egyptian Language Model

A research project: **our own model of Egyptian Arabic**, built from the rules we write down and the
lines we correct, that serves the studio's speech (TTS), its recogniser (STT), its ways of speaking,
its acting and its animation. Mostafa asked for it on 2026-12-24: a strong Egyptian language model
built from scratch, on a linguistic basis, that analyses the language, the mood, the logic, the
situation, the goal and the context of what is said, and that stays a reference for the research.

The code and the data are in `ml/egyptian-lm/`. The studio does not use the model yet. Each part
goes in only when it beats what the studio does today, on the tests below.

_Last reviewed: 2026-12-24._

## What "from scratch" means here

The same as for the [Motion Tracker Model](Motion-Tracker-Model.md):

- Every weight starts random, and the tokenizer is our own. No ready language model is fine-tuned into it.
- The rule base, the labels and the data are ours, and each fact says how sure it is.
- Ready models (Nile-Chat, the Egyptian Whisper, the studio's own rules) are what we measure against.
  They are not the model's teachers.

What it is **not**: a general chat model. Nile-Chat ([MBZUAI-Paris, 2025](https://arxiv.org/abs/2507.04569))
learned from billions of words on large GPUs; a model trained at home cannot beat it at everything.
The goal is narrower and harder to fake: to be the best at **our tasks, on our material**, and to get
every word Mostafa corrected right, every time.

## What it serves

| Studio part | What the model gives | What does it today |
| --- | --- | --- |
| The narrator (TTS) | The spoken form of each line, written the way the narrator follows (marks included), its sounds and its stress | The rules in `lib/voice/pronunciation.ts` and `egyptianText.ts`. They stay as a guard: a line they cover must come out the same |
| The recogniser (STT) | Picks the most Egyptian of the recogniser's guesses, and writes it in the studio's spelling | The Egyptian Whisper alone, which often goes back to formal spelling |
| Ways of speaking | The manner of each line (explain, story, question, lively, calm) | Patterns in `lib/voice/autoStyle.ts` |
| Acted scenes and animation | Mood, beat, gesture, to whom, how tense, for every line | The stage directions the author writes, read by `lib/skits/skit.ts` |
| Writing scripts | Flags a line that is not Egyptian, is too formal, or rushes the explanation | Nothing yet |

The model makes no sound itself. Mostafa chose open voices over a speech model of our own
([AI Media Plan](AI-Media-Plan.md)), so the model serves the narrator through the text it is given.

## The analysis layers

Every line is described in the same layers, with fixed lists of values in
`ml/egyptian-lm/schema/labels.json`. Where the studio already has a name for a value, the label
says which, so the model's answer plugs straight in.

| Layer | Arabic | The question | Values | In the studio |
| --- | --- | --- | --- | --- |
| Language | اللغة | How is it said? | Spoken form, sounds, register (everyday, educated, formal, child) | The narrator's text |
| Mood | المود | How does the speaker feel? | 17, from calm and happy to sarcastic and reassuring | `SkitEmotion` |
| Logic | المنطق | How does it follow from the line before? | Cause, result, contrast, condition, example, analogy, conclusion, correction, misreading, echo and others | New |
| Situation | الموقف | Where, between whom, for whom, how tense? | Setting, relation, audience, tension | `SkitPlace`, `SkitAudience` |
| Goal | الهدف | What does the speaker want from it? | Inform, explain, ask, correct, warn, advise, persuade, joke, complain, defend and others | New |
| Context | سياق الكلام | What came before, and what is the scene for? | Speaker, the lines before, the scene's point, said to the partner or the viewer | `SkitLine.to` |
| Scene beat | دور الجملة | What is the line's part in the scene? | Setup, problem, joke, reaction, turn, explain, point, recap | `SkitBeat` |
| Delivery | الأداء | How is it acted? | Pace, pauses, melody range, pitch, manner, gesture | `deliveryOf`, `SkitGesture`, `MannerKind` |

### How sure

Each value carries how sure it is. When two sources give a different value, the surer one wins.

| Level | Meaning |
| --- | --- |
| measured | The sound was measured on the narrator or in a recording |
| heard | Mostafa heard it and said what is right |
| approved | Mostafa heard the line and accepted it |
| written | The script's author wrote it as a stage direction |
| rule | A known rule of Egyptian Arabic, not yet heard or measured on our material |
| guess | Claude's reading. It counts for nothing until a person checks it |

## The rule base

`ml/egyptian-lm/rules/phonology.json` writes down the sounds of Cairo Arabic in IPA: the consonants
and which letters make them, the vowels (including eː and oː, which the script cannot show), the sun
letters, and each rule with an example, how sure it is and where the studio uses it. Today it holds
16 rules: 7 heard or measured on our narrator, 9 known rules not yet checked on our material.

| Rule | Example | How sure |
| --- | --- | --- |
| ث is t in everyday words, s in learned ones | كتير, مسلا | measured |
| ثانية, the unit, is sanya with its weight on the first part | بالسانية | heard |
| The middle letter of a فعّل verb is held | بيخزّن | heard |
| عشرة and سبعة before a part of the day end open | عشرا الصبح | heard |
| Three to ten أيام take a t | خمس تيام | measured |
| A word describing two things takes the dual's vowel (grammar, not dialect) | برقمين مختلفَين | heard |
| ق is a glottal stop in everyday words | قلت is ʔult | rule |
| ج is g | جميل is gamiːl | rule |
| Stress falls near the end on a heavy syllable | مدرسة is mad-RA-sa | rule |

The narrator's own rules stay in the studio's code, where [Egyptian Pronunciation](Egyptian-Pronunciation.md)
describes them; the rule base points to them and does not copy them. `egyptian_lm/phonemes.py`
turns letters into sounds by these rules. It is the **baseline** the spoken-form model has to beat:
without marks, جميل comes out as its consonants and long vowel only (gmiːl), because the script
does not say the short vowels. Telling them is the model's job.

Still open: which learned words keep q (القرية, الحقيقة), decided word by word with Mostafa, and the
stress of English words inside Arabic.

## The record

One line per record, in JSON Lines files under `ml/egyptian-lm/data/`.

| Field | What it holds |
| --- | --- |
| `id` | `heard/<day>/<n>`, `scene/<template>/<n>`, and later `lesson/...`, `recording/...` |
| `written` | The line as the script writes it |
| `spoken` | What the narrator must be given, or null when nobody has settled it |
| `wrong` | For a heard mistake: what was heard and what is right |
| `speaker` | Who says it |
| `context` | `scene`, `prev` (the ids of the lines before), `audience`, `setting`, `relation`, `register`, `point` |
| `analysis` | `mood`, `beat`, `goal`, `logic`, `gesture`, `to`, `manner`, `tension` |
| `delivery` | `pace`, `pauses`, `range`, `pitch`, `voice`, `seed`, as the narrator said an accepted line |
| `certainty` | How sure each field above is, by its name |
| `source` | `kind` (heard, scene, lesson, recording, dataset), `ref`, `licence` |

```json
{"id": "scene/two-countries/03", "written": "تلاتة بالظبط! ودخلت تلاتة بالثانية.",
 "spoken": "تلاتة بالظبط! ودخلت تلاتة بِالسَّنْيَة.", "speaker": "ماركو",
 "context": {"scene": "two-countries", "prev": ["scene/two-countries/02"], "audience": "adults", "setting": "cafe", "relation": "friends", "register": "educated"},
 "analysis": {"mood": "annoyed", "beat": "setup", "goal": "defend", "logic": "answer", "manner": "lively", "tension": "high"},
 "delivery": {"pace": 0.95, "pauses": 1.15, "range": 1, "pitch": 2, "voice": "VoiceTut-Mostafa", "seed": 1234},
 "certainty": {"spoken": "approved", "mood": "written", "beat": "rule", "goal": "guess", "logic": "guess"},
 "source": {"kind": "scene", "ref": "frontend/src/lib/skits/templates.ts#two-countries", "licence": "own"}}
```

`data/studio/` is written from the studio's own files by `scripts/export_studio.mjs`: every mistake
in `HEARD`, every accepted line in `APPROVED` with how it was said, and every line of the ready acted
scenes with its stage directions. Those files stay the only place a correction is written, and the
test fails when the export is out of date. `data/annotated/` adds analysis on top, by record id; a
file per annotator and day.

## Data

| Source | What | Licence | Trained on |
| --- | --- | --- | --- |
| Mistakes Mostafa heard | 6 lines with their cure |
| Words read two ways (`senses.ts`) | 28 example sentences, 14 words | Own | Yes, and tested forever | Own | Yes, and tested forever |
| Accepted acted scenes | 23 lines as the narrator said them | Own | Yes, and tested forever |
| The 13 ready acted scenes | 127 lines with mood, beat and gesture written by the author | Own | Yes |
| Mostafa's lessons and scripts | Next | Own | Yes |
| Words of Mostafa's own recordings | Later, on the Mac only, after he agrees | Own | Yes |
| [Egyptian Arabic Dialogue](https://huggingface.co/datasets/fr3on/egyptian-dialogue) | Dialogue text | CC-BY-4.0 | Candidate; read before use |
| [FLEURS Egyptian](https://huggingface.co/datasets/MohamedRashad/fleurs-ar-eg) | Read speech with text | CC-BY-4.0 (FLEURS) | Test set for the recogniser |
| [NileTTS](https://huggingface.co/datasets/KickItLikeShika/NileTTS-dataset) | Speech with text | Apache-2.0 | Candidate; how it was made to be read first |
| [Masri 100h](https://huggingface.co/datasets/ehabnegm/100-hour-Egyptian-dataset-single-speaker) | One speaker, 100 hours | CC-BY-NC-4.0 | No: non-commercial |
| [ArSyra Egyptian](https://huggingface.co/datasets/ArSyra/arsyra-egyptian) | Text | CC-BY-NC-SA-4.0, gated | No: non-commercial |
| Cartoons and films | Notes only ([Cartoon Studies](Cartoon-Studies.md)) | Their owners' | Never: no line, voice or picture is kept |

Only our own lines and openly licensed data (CC0, CC-BY, CC-BY-SA, Apache, MIT) are trained on, with no research-only exception: Mostafa chose it on 2026-12-24, so the model can be used anywhere in the studio. Licences were read from each dataset's card on 2026-12-24. A dataset is read and checked before any
of it comes in, and `corpus.trainable` keeps every record whose licence is not open out of the
weights.

## The models

Three small models, trained in this order. Each one passes only when it beats what the studio does
today, on lines it never saw.

| Model | Input and output | Size | Passes when |
| --- | --- | --- | --- |
| Tokenizer (built) | Our own byte-pair pieces, learned from our lines, so بـ هـ حـ and ها ش become pieces of their own | 2,000 to 16,000 pieces | Shared by the three models |
| M1, spoken form | Written line to spoken form with marks, and its sounds; decides from the sentence whether a letter is held ([by meaning](#reading-a-word-by-its-meaning)) | About 10 M weights, encoder and decoder | Every heard mistake right, every accepted line exactly the same, every word read two ways right, and fewer mistakes than the rules on a set Mostafa checked |
| M2, analysis | A line, the two before it, the speaker and the scene's point, to every analysis layer | About 20 M weights, one encoder with a head per layer | Agrees with Mostafa's labels more often than the stage-word reader and `autoStyle` |
| M3, Egyptian language model | Predicts the next piece; ranks the recogniser's guesses | 30 to 120 M weights, decoder | Fewer word errors than the Egyptian Whisper alone, on FLEURS Egyptian and on Mostafa's recordings |

M1 also learns from open text that the studio's own rules rewrite, so it sees far more than the
lines we corrected by hand; the hand-corrected lines are weighted up and always tested. Later, M1
and M2 can move onto M3 as their shared base.

## Reading a word by its meaning

Arabic writes many words the same whatever they mean, and the narrator guesses. On 2026-12-24 it read
خصمت with a held ص; it means "deducted" there, خَصَمْت, with nothing held. The same spelling نزل is
نِزِل (went down) in "نزل من العربية" and نَزِّل (installed) in "نزّل البرنامج"; علم, فهم, درس, وصل, رجع,
كبر and the other roots the studio's rules leave alone because they can go either way are the same.
The rules cannot decide them, because only the sentence says which one is meant. **This is a task of
its own for M1:** from the whole sentence, decide whether the letter is held, and write the word's
vowels so the narrator cannot guess wrong.

- **One list:** the words and their readings are kept in the studio, in `frontend/src/lib/voice/senses.ts`
  (with the acted scenes): each reading has its spoken form, whether it is held, its meaning in
  Arabic and English and an example sentence (`SENSES`). A mistake Mostafa hears still goes into `HEARD`. The
  export brings both here (`data/studio/senses.jsonl`). A reading Mostafa has not heard is marked as
  a rule until he does.
- **The test:** `egyptian_lm/senses.py` gives a reader each example as written and checks the word it
  gives back. It counts sentences, and words whose readings all come out right. Always holding or
  never holding gets about half the sentences and none of the words, so the second number is the one
  that counts. A word with one reading only (خصمت) must come out with nothing held.
- **Two sets:** the studio's examples (28 sentences, 12 words with both readings) are a guard: the
  rules were written for them and get them all. The real test is `data/heldout/`, 22 new sentences
  no rule was written for and nothing is trained on, marked as Claude's guess until Mostafa hears them.
  If one of them goes into `senses.ts`, it leaves the test and a new one is written.
- **Where it stands (2026-12-24):** on the new sentences, the text as written gets no word right and
  half the sentences; the studio's rules get 7 of 11 words and 18 of 22 sentences. They miss a held verb
  with a prefix or an ending before its object (ترجّع الكتاب, عرّفني على), and two where the object
  is a place or a thing (دخّل العربية الجراج, كبّر الخط). That gap is the model's first target.
- **Passes when:** every word with two readings is right in every example, more words are right than
  with the studio's rules, and no word with one reading gets a shadda.
- **Limit:** whether the narrator holds a letter by itself, as with خصمت, is heard by Mostafa or
  measured on the engine; the test checks what the narrator is given.

## Where it trains

The three fit Mostafa's Mac mini (M4 Pro, 24 GB) and train on its GPU through PyTorch, as the
motion tracker does, in minutes to a few hours. Its disk is nearly full, so the data is kept under
about 1 GB and the models are exported to ONNX for the studio, which runs offline. Nothing runs on
the Mac while the voice training is running there; the first runs are in the cloud, where the
models are small enough to train slowly on a CPU.

## How the data grows

1. Scripts, scenes and lessons come in through the export.
2. Claude adds the analysis as a guess, in `data/annotated/claude-<day>.jsonl`.
3. Mostafa checks it, and what he says comes in as heard or approved, which wins over the guess.
   A small owner-only page to do that by tapping is a later step.
4. Every heard mistake and accepted line stays in the tests, so a later model cannot lose it.

## Steps

- [x] Labels, rule base, record format, export from the studio, checks, sounds by rule, our tokenizer
- [x] Analysis of the two accepted scenes (23 lines), as a guess
- [x] The test for reading a word by its meaning, its export, and 22 new test sentences
- [x] The words read two ways are in the studio's `senses.ts` (27 readings of 14 words)
- [ ] After the acted scenes merge: run the export on `main` and keep the check green
- [ ] Mostafa checks the 23 guessed lines
- [ ] Analyse the other eleven scenes, then the lessons
- [ ] Read the candidate datasets and take in the ones that fit
- [ ] Train M1 and test it against the rules
- [ ] Train M2 and test it against the stage-word reader and `autoStyle`
- [ ] Train M3 and test it on the recogniser
- [ ] The owner-only page for checking labels

## Running it

```bash
cd ml/egyptian-lm
python3 -m pytest -q tests
node scripts/export_studio.mjs           # after a change to HEARD, APPROVED or the scenes
python3 -m egyptian_lm.corpus            # what the dataset holds, and any problem
python3 -m egyptian_lm.senses             # words read two ways: the baselines' scores
python3 -m egyptian_lm.phonemes "تلاتة بِالسَّنْيَة"
python3 -m egyptian_lm.tokenizer data/tokenizer.json --size 2000
```

## Linguistic references

The rule base follows the standard descriptions of Cairo Arabic, and a rule taken from them is
marked `rule` until our own material confirms it.

- Janet C. E. Watson, *The Phonology and Morphology of Arabic*, Oxford University Press, 2002. Cairene
  syllables, stress and vowel loss.
- Manfred Woidich, *Das Kairenisch-Arabische: Eine Grammatik*, Harrassowitz, 2006.
- El-Said Badawi and Martin Hinds, *A Dictionary of Egyptian Arabic*, Librairie du Liban, 1986.
- Hassan Gadalla, *Comparative Morphology of Standard and Egyptian Arabic*, Lincom Europa, 2000.
- T. F. Mitchell, *An Introduction to Egyptian Colloquial Arabic*, Oxford University Press, 1956.
- MBZUAI-Paris, [Nile-Chat: Egyptian Language Models for Arabic and Latin Scripts](https://arxiv.org/abs/2507.04569), 2025. The ready model to compare with.

Related: [Egyptian Pronunciation](Egyptian-Pronunciation.md) · [Voice Engine](Voice-Engine.md) ·
[Acted Scenes](Acted-Scenes.md) · [Cartoon Studies](Cartoon-Studies.md) · [Motion Tracker Model](Motion-Tracker-Model.md)
