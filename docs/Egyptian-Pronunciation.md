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
| 2026-12-24 | أنا خصمت | خصَّمت, a held ص | one ص: deducted | خَصَمْت |
| 2026-12-24 | يعدّي | a heavy ع: the vowel after it far back (second formant near 900 Hz) | a light ع (near 1400 Hz), the held د as it was | يِعَدّي |
| 2026-12-24 | النت, جهازك at the end of a phrase | the last letter pulled away from the word, heavy | said lightly, in one go | the same words; the quiet inside them is cut |

**يعدّي was measured against real speech on 2026-12-24.** In most of 17 clips of Egyptians saying يعدّي, بيعدّي, هيعدّي, نعدّي and
عدّى (two open sets of Egyptian speech) the vowel after ع is at about 1,400 to 1,700 Hz (second formant), first formant 720 to
1,030. The rejected take was near 900. The corrected line is near 1,390 with 800, at the edge of what they do.
هعدّي needs no rule: as written it is near 1,550, and with a written vowel it falls to 1,230.

**A rejected recording is taken out of use the same day.** Two samples of other work carried the old take after the word was
corrected, so the mistake was heard again. The rejected takes now lie in a folder of their own, and a new sample
takes its lines from the corrected ones.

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

## The shadda comes from the meaning

Many verbs are written the same and said in two ways: الطلب **يوصل** للموقع arrives, and **أوصل** طلبك delivers
(أوَصَّل). `frontend/src/lib/voice/senses.ts` reads the words around such a verb:

| What is around it | Reading | Example |
| --- | --- | --- |
| Nothing after it, or where, when and how | not held | لحد ما يخلص, يوصل للموقع |
| A place after a verb of moving | not held | وصل البيت |
| Something it acts on, and who does it is known | held | كريم خلّص الشغل, ينفّذ العملية ويرجّع رقم |
| Something after it, but who does it is not named | unsure | وصل نفس الطلب |

- A mark the author writes always wins: أوصّل is held, يوصِل is not.
- When the sentence does not settle it, the narrator gets the word as written, and the Audio panel lists it
  under **Words with two readings** with both meanings. The pick is kept on the scene (`readings`), so the
  script and the captions do not change.
- `SENSES` is the one list of these words, each with its meaning and a sentence that is enough to tell. The
  test says every example. The Egyptian language model learns from the same list. A reading without a
  `heard` day is a rule Mostafa has not heard yet.
- خصم has no held reading. Measured: the ص of "أنا خصمت" lasted 120 ms, and 70 ms with the vowels written.
  يتخصمش went from 120 to 90 ms the same way.

This is a set of rules, not understanding: it looks at a few words, and asks when they are not enough.

## How a phrase ends

People say the last word of a phrase lightly. The narrator closes a final ت or ك for up to 200 ms before
releasing it, and the longer pauses of an explanation took that quiet for a pause and stretched it to 340 ms
and more, so النت and جهازك came out pulled apart. In the Egyptian dubs this quiet is 60 to 180 ms
([Cartoon Studies](Cartoon-Studies.md)).

`withLightEndings` in `frontend/src/lib/voice/speaking.ts` finds a short puff without voice after a quiet, at
the end of a phrase, and brings it to 80 ms after its word, before the pauses are made longer. The vowel and
the letter stay as they were spoken. An explanation is still slow through its pace and its pauses. A test
fails when a last letter is more than 160 ms away from its word.

## Limits

- Claude measures sound and reads what a recogniser hears. It does not listen, so a wrong vowel or a wrong
  stress is found by Mostafa's ear.
- ق in learned words (القرية, الحقيقة) is still open: some keep it and some do not.

Related: [Voice Engine](Voice-Engine.md) · [Acted Scenes](Acted-Scenes.md) · [Egyptian Language Model](Egyptian-Language-Model.md)
