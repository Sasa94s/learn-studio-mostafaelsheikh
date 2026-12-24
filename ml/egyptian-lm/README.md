# Egyptian language model

Our own model of Egyptian Arabic, built from the rules we write down and the lines Mostafa
corrected, for the studio's narrator, recogniser, ways of speaking, acting and animation. The plan,
the analysis layers, the data and the tests each model has to pass are in
[docs/Egyptian-Language-Model.md](../../docs/Egyptian-Language-Model.md).

```bash
cd ml/egyptian-lm
python3 -m pytest -q tests                     # nothing to install but pytest
node scripts/export_studio.mjs                 # after a change to HEARD, APPROVED or the scene templates
python3 -m egyptian_lm.corpus                  # what the dataset holds, and any problem in it
python3 -m egyptian_lm.phonemes "تلاتة بِالسَّنْيَة"
python3 -m egyptian_lm.tokenizer data/tokenizer.json --size 2000
```

| File | What it is |
| --- | --- |
| `schema/labels.json` | The fixed values of every analysis layer, with their Arabic names and the studio's own names |
| `rules/phonology.json` | Our rule base: the sounds of Cairo Arabic, each rule with how sure it is and where the studio uses it |
| `data/studio/*.jsonl` | Written by `scripts/export_studio.mjs` from the studio's code. Never edit by hand |
| `data/annotated/*.jsonl` | Analysis added on top, by record id: one file per annotator and day |
| `egyptian_lm/corpus.py` | Reads, merges and checks the dataset |
| `egyptian_lm/phonemes.py` | Sounds from letters by rule: the baseline the spoken-form model must beat |
| `egyptian_lm/senses.py` | The test of reading a word by its meaning (held or not), with its baselines |
| `scripts/studio_rules.mjs` | Runs the studio's word rules on lines, as a baseline |
| `egyptian_lm/tokenizer.py` | Our own byte-pair tokenizer, learned from our lines |
| `scripts/export_studio.mjs` | Brings `HEARD`, `APPROVED`, the acted scene templates and `senses.ts` in from `frontend/src` |

Corrections are written only in the studio (`frontend/src/lib/voice/pronunciation.ts` and
`approvedSpeech.ts`). The export brings them here; the test fails when it is out of date.
