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
6. The research dataset is exported again (`node ml/egyptian-lm/scripts/export_studio.mjs`), so the
   [Egyptian Language Model](Egyptian-Language-Model.md) learns the cure and is tested on it.

## What was right must stay right

A rule can also spoil a word that was fine: on 2026-12-24 the rule for doubled verbs turned تخيّل into
تُخَيِّل. So the lines Mostafa has heard and accepted are kept in `frontend/src/lib/voice/approvedSpeech.ts`
as the narrator gets them, with their pace, pauses and pitch, the voice and the seed. The same input gives
the same speech, and a test in `skits.test.ts` fails when any of them would change. Before a rule goes in:

- run that test, and add each newly accepted scene to the list;
- only make a rule for words that were heard or measured wrong, and leave out shapes it was not measured on;
- measure the vowels of a word whose spelling a rule changes, not only the letter it was changed for;
- when a scene is made again, only the lines that were complained about may be new.

## What was heard

| Day | Written | Heard | Right | What the narrator is given |
| --- | --- | --- | --- | --- |
| 2026-12-24 | بالثانية | بالتانية, then formal: the weight on "ni" | SAN-ya, the weight on the first part | بِالسَّنْيَة |
| 2026-12-24 | بيخزن | a short ز | بيخزّن | بيخَزِّن |
| 2026-12-24 | عشرة الصبح | formal, with the ت said; then عِشرا, after our own rule: another word | عَشرا الصبح, with an open ع | عَشرا الصبح |
| 2026-12-24 | تخيّل | تُخَيِّل, after our own rule | as it was before | تخيّل |
| 2026-12-24 | برقمين مختلفين | مختلفِين, the plural | the dual: there are two numbers | مختلفَين |

## The rules

| Rule | Example | What was measured |
| --- | --- | --- |
| ث is س in learned words and ت in everyday ones | مثلا is مسلا, كثير is كتير, المرة الثانية is المرة التانية | The narrator picks ت by itself. The hiss of مثلا and the stop of الثلج and ثلاث were measured in an Egyptian dub |
| A doubled letter is written with its شدة and the vowels around it | بيخَزِّن, بيفَكَّر, هنغَيَّرها | The شدة alone is ignored: the ز of بيخزّن lasted 80 ms, and 160 ms with the vowels. The stop in بيفكّر went from 60 to 120 ms |
| ثانية with ال is written with its vowels | السَّنْيَة | In بالسانية the loudest part was "ni"; with the vowels it is "san", as in the سانية of the accepted father and son scene |
| عشرة and سبعة before a part of the day end open, and their first letter gets its fatha | عَشرا الصبح | The stop of the ت before الصبح went away. Without the fatha the narrator said عِ in both lines of the scene (first formant about 450 Hz, second about 1,350 to 1,800); with it عَ (about 800 and 1,000 to 1,250). One, three, five, eight and nine were measured too and had no ت |
| مية before what it counts is ميت | 100 جنيه is ميت جنيه, 300 مرة is تلتميت مرة | Known rule, not heard yet |
| Other numbers are left as written | عشرة جنيه, عشر طلبات, أربعة, تسعة | Measured: their first vowel is already open |
| Three to ten أيام take a ت | 5 أيام is خمس تيام | Measured in an Egyptian dub |

A verb is doubled without its sign only when it can mean nothing else. بينزل can be "goes down", so write
بينزّل when it should be held; أسرع and أوضح stay "faster" and "clearer". Vowels you write yourself are
never changed. A verb that starts with ت or ا (تخيّل, اتغيّر) is another shape and is left alone.

## Grammar

Some mistakes are not about dialect. مختلفين is written the same for two and for many, and only the word it
describes tells them apart. `frontend/src/lib/voice/grammar.ts` looks at the words around it and writes the
vowel that carries the meaning, before the pronunciation rules run. The caption keeps the script's spelling.

| Rule | Example | Left alone |
| --- | --- | --- |
| A describing word that starts with م and follows a dual is a dual | برقمين مختلفَين, الملفين المفتوحَين | Many (المهندسين مختلفين), اتنين مستخدمين, everyday words (يومين حلوين), and a new clause |
| Words that compare the two (مختلف, متشابه, متساوي...) reach over one word | نوعين تخزين مختلفَين | |

Measured on the narrator: the ending of مختلفين had its formants at about 250 and 2,400 Hz, the "ee" of مين.
With the fatha it is about 320 and 2,100 to 2,180, the same as the end of اتنين and منين. The spelling
مختلفَيْن was tried too and came out as a formal "ay", so it is not used.

A dual is known from the list of counted things in `grammar.ts` (رقم, نوع, يوم, ساعة...). When a dual is
missed, add its word there.

## Limits

- Claude measures sound and reads what a recogniser hears. It does not listen, so a wrong vowel or a wrong
  stress is found by Mostafa's ear.
- ق in learned words (القرية, الحقيقة) is still open: some keep it and some do not.

Related: [Voice Engine](Voice-Engine.md) · [Acted Scenes](Acted-Scenes.md) · [Egyptian Language Model](Egyptian-Language-Model.md)
