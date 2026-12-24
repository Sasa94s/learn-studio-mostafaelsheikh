# Egyptian Pronunciation

The narrator has to speak Egyptian Arabic without mistakes. It reads what is written, and Arabic is
mostly written without the signs that settle a word, so the studio rewrites a few words before they are
spoken. Captions keep the script's own spelling. Every lesson, acted scene and caption goes through it.

## A mistake must not come back

Each mistake Mostafa hears is handled the same way:

1. It goes into `HEARD` in `frontend/src/lib/voice/pronunciation.ts`, with the line it was heard in, what
   was wrong and what is right, and into the table below.
2. Spellings are tried on the real narrator and measured, because it does not follow every sign.
3. The fix is a rule for the whole family of words, not for one line.
4. The test in `voice.test.ts` says every line in `HEARD` again on each run and fails when one is lost.
5. Speech already made with the old spelling is made again by itself.

## What was heard

| Day | Written | Heard | Right | What the narrator is given |
| --- | --- | --- | --- | --- |
| 2026-12-24 | بالثانية | بالتانية | بالسانية | بالسانية |
| 2026-12-24 | بيخزن | a short ز | بيخزّن | بيخَزِّن |
| 2026-12-24 | عشرة الصبح | formal, with the ت said | عشرا الصبح | عشرا الصبح |

## The rules

| Rule | Example | What was measured |
| --- | --- | --- |
| ث is س in learned words and ت in everyday ones | مثلا is مسلا, كثير is كتير, المرة الثانية is المرة التانية | The narrator picks ت by itself. The hiss of مثلا and the stop of الثلج and ثلاث were measured in an Egyptian dub |
| A doubled letter is written with its شدة and the vowels around it | بيخَزِّن, بيفَكَّر, هنغَيَّرها | The شدة alone is ignored: the ز of بيخزّن lasted 80 ms, and 160 ms with the vowels. The stop in بيفكّر went from 60 to 120 ms |
| عشرة and سبعة before a part of the day end open | عشرا الصبح | The stop of the ت before الصبح went away. One, three, five, eight and nine were measured too and had no ت |
| مية before what it counts is ميت | 100 جنيه is ميت جنيه, 300 مرة is تلتميت مرة | Known rule, not heard yet |
| Three to ten أيام take a ت | 5 أيام is خمس تيام | Measured in an Egyptian dub |

A verb is doubled without its sign only when it can mean nothing else. بينزل can be "goes down", so write
بينزّل when it should be held; أسرع and أوضح stay "faster" and "clearer". Vowels you write yourself are
never changed.

## Limits

- Claude measures sound and reads what a recogniser hears. It does not listen, so a wrong vowel or a wrong
  stress is found by Mostafa's ear.
- ق in learned words (القرية, الحقيقة) is still open: some keep it and some do not.

Related: [Voice Engine](Voice-Engine.md) · [Acted Scenes](Acted-Scenes.md)
