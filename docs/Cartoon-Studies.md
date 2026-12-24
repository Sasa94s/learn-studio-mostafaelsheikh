# Cartoon Studies

What was watched, what was seen, what the studio took from it, and what to look for next time. One
entry per cartoon or film that Mostafa names, so a second look starts from here and not from zero.

_Last reviewed: 2026-12-24._

## Rules

- **Before watching:** read the title's entry, above all **Still missing** and **Next time**.
- **After watching:** add the date, the video's link and the seconds watched, then fill the five
  parts: motion, face, delivery, drawing, speech. An empty part is written as "not studied".
- Take every useful preset: motion, face, delivery and, for original looks, the drawing style.
- Watch only, in the browser. Download nothing. No character, picture, voice, line or gesture is
  copied, and no actor's voice is kept, used as a clip or trained on. The notes here are written words.
- What was measured, what was read and what is a guess are kept apart (see [How sure](#how-sure)).

## Where each title stands

| Title | Motion | Face | Delivery | Drawing | Speech | In the studio |
| --- | --- | --- | --- | --- | --- | --- |
| [Krombo](#krombo) | Yes | Yes | Yes | Yes | Text of 1 episode | Cartoon, and its big, calm and fast versions |
| [Hamoksha](#hamoksha) | Yes | Yes | Yes | Yes | Text of 1 episode | Cut-out cartoon |
| [Timmy Turner](#timmy-turner) | Yes | Yes | Yes | Yes | Text of 1 episode | Wacky TV cartoon |
| [Hercules](#hercules) | Yes | Yes | Yes | Yes | **No** | Slow burn |
| [Aladdin](#aladdin) | Yes | Yes | Sad scene only | Yes | Text of 1 scene | Feature film, Heavy-hearted |
| [Tarzan](#tarzan) | Yes | Yes | Yes | Yes | Text of 1 scene | Shy and curious |
| [Monsters, Inc.](#monsters-inc) | Yes | Yes | Yes | Yes | Text of 1 scene, 4 sounds measured | Warm and chatty, Deadpan |
| [Recess](#recess) | Yes | **No** | **No** | Yes | **No** | Explainer |

The styles are described in [Acting styles](Cinematic-Animation.md#acting-styles).

## Egyptian speech

This is what the narrator must get right. The spoken form is what the narrator should say; the
column on the right says where it comes from. The list of corrections the narrator really uses is in the code, `lib/voice/egyptianText.ts`
(see [Voice Engine](Voice-Engine.md)). This page only feeds it.

### How sure

- **Measured:** the sound itself was measured in the dub.
- **Written so:** YouTube's automatic captions wrote the word the Egyptian way by themselves. They
  often go back to the formal spelling (`ثلاثه`, `الثلج`), so a formal spelling there proves nothing.
- **Rule:** the word was said in the dub, and the spoken form is the known Egyptian rule. It was not
  measured. Mostafa's ear decides.

Claude cannot listen like a person. It reads captions and measures sound, so stress, melody and a
wrong vowel are not caught here.

| Written | Say | Heard in | How sure |
| --- | --- | --- | --- |
| مثلا | مسلا. ث as س | Monsters, Inc. 0:39 | **Measured:** 70 ms of hiss, the same as the س of سهل two seconds before |
| الثلج | التلج. ث as ت | Monsters, Inc. 1:10 | **Measured:** the sound stops, then a short burst, no hiss |
| ثلاث أيام | تلات تيام. The ت is held into the next word | Monsters, Inc. 1:35 | **Measured:** two stops of 85 and 100 ms, no hiss |
| ثلاثة، اثنين | تلاتة، اتنين | Krombo 8:48, 12:42 | Written so |
| الثاني، ثانية (another) | التاني، تانية | Krombo 3:36, Timmy 6:11 and 9:08 | Written so |
| كثير | كتير | Krombo 5:27, Hamoksha 4:23, Timmy 8:26 | Written so |
| الآن | دلوقتي. ق as a catch in the throat | Monsters, Inc. 1:36, and most titles | Written so; the stop is 65 ms |
| اليوم | النهارده | Krombo 6:41, Timmy 0:48 | Written so |
| زجاجة | إزازة or قزازة, both in one scene | Krombo 3:21, 4:02 | Written so |
| قريب، قوي، أقدر، تقلق، قلت | ق as a catch: أريب، أوي، أأدر، تئلأ، ألت | Tarzan 0:08 to 0:57, Aladdin 0:36 | Rule |
| القرية، القطبي، الحقيقة، قانوني | Learned words. Some keep ق, some take the catch; ask Mostafa word by word | Monsters, Inc. 1:13 to 2:22, Timmy 0:55 | Open |
| جنيه، جميل، جديدة، جزار | ج as in "go", never as in "jam" | Hamoksha 0:25 and 1:28, Monsters, Inc. 2:22 | Rule |
| ميرسي، مستر، سايبر، كيبورد | Foreign words keep their own sounds, with Egyptian endings | Tarzan 2:00, Krombo 6:57 to 12:04 | Rule |
| مدلّعين، مقدّر، تنضّف، بيكلّم، يكسّر | The doubled letter is held about twice as long | Monsters, Inc. 0:36, 1:23, 1:29, Tarzan 0:00, 0:50 | Rule. Measuring failed: the music covers it |
| ما أقدرش، ما بيتكلمش، ما فيش | One word, the weight at the end: مأدرش، مبيتكلّمش، مفيش | Tarzan 0:00 to 2:07, Timmy 2:42 | Rule |
| نص ساعة، 50 جنيه، 100 جنيه | نُصّ ساعة، خمسين جنيه، ميت جنيه. مية becomes ميت before what it counts | Hamoksha 1:28 to 1:46, 6:42 | Rule |

**What the narrator got wrong so far, and what the dubs say about it:**

- **الثانية** (the unit of time) said with ت: مثلا above supports س for learned words. The word itself was not found in any of the titles.
- **بيخزّن** without its شدة: many doubled verbs of the same shape were found (بيكلّم, يكسّر, تنضّف), but
  their length could not be measured under music. Needs a scene with a voice alone.
- **10 الصبح** said the formal way: no title says a clock time. The Egyptian rule is عشرة الصبح, with
  the feminine number and no "الساعة العاشرة صباحا".

### Words of everyday speech for scripts

Common in these dubs, and useful so a script does not sound translated: طب، أمال، بقى، يعني، أصل،
لسه، برضه، أهو، يا دوبك، حيلك، فكك، بالذمة، ولا إيه، معلش، على طول، من غيرك. Hamoksha adds street
words that do not belong in a lesson.

## The studies

Delivery numbers are rough: 16 to 30 seconds of each scene with its music still in. A beat is a
loudness peak, near a syllable. A pause is a gap over 0.15 s. Range is how far the pitch moves, in
semitones, without the highest and lowest tenth.

### Krombo

*المفتش كرومبو*, Egyptian 3D cartoon. Studied 2026-12-23, text read 2026-12-24.

- **Watched:** [يوميات المفتش كرومبو, part 2, episode 9](https://www.youtube.com/watch?v=o9eBo3HoCSo)
  (captions read in full) and [مين اللي سرق الغسيل](https://www.youtube.com/watch?v=gpa3FWp30vQ), scenes of each, 25 frames a second.
- **Motion:** a new pose about every 1 to 1.8 s; the arm crosses in 4 frames, the move lasts 0.35 s, then
  it is held with a slow drift. The head leads, the feet stay. A listener hardly moves.
- **Face:** heavy lids, thick brows, one brow up for doubt, a slow blink as the head turns. A few big
  mouths with the upper teeth showing.
- **Delivery:** 4 to 5 beats a second, 7 to 11% pauses, all under 0.4 s, 13 to 19 semitones.
- **Drawing:** 3D, big head, heavy lids, thick brows.
- **Speech:** short lines, repeated catch phrases, names that rhyme, foreign words used as jokes. A suspect
  list is counted "واحد، اتنين، تلاتة", a good model for steps in a lesson.
- **Still missing:** how the voice changes between the characters, and the question at the end that asks the viewer.
- **Next time:** the closing question of an episode, for its pause and its look at the camera.

### Hamoksha

*حموكشة*, Egyptian flat 2D cartoon. Studied 2026-12-23, text read 2026-12-24.

- **Watched:** [اول ليلة في رمضان](https://www.youtube.com/watch?v=_OcyyjPDlJA) and a second episode, most likely
  [ضياع فلوس الدروس](https://www.youtube.com/watch?v=Nk03USiOxKo): its link was not written down, and its length fits. The captions of that one were read in full.
- **Motion:** body and arms almost still. The head tilts in about 0.4 s and stays.
- **Face:** wide eyes that shut at once in a blink. A few drawn mouths, changed every 2 frames or more, nothing in between.
- **Delivery:** 4 beats a second, 24% pauses with stops of 1 to 1.8 s, about 9 semitones: dry.
- **Drawing:** flat cut-out, wide round eyes.
- **Speech:** the most everyday Egyptian of all the titles: money, school, food. Good for prices and counting.
- **Still missing:** the arms when a character is angry.
- **Next time:** scenes with money and numbers, to check how each number is said.

### Timmy Turner

*The Fairly OddParents*, Egyptian dub. Studied 2026-12-23, text read 2026-12-24.

- **Watched:** one episode filmed from a TV, about 10 minutes, in Fairy World. **Its link was not
  written down.** For speech, the captions of [حادثة تبادل](https://www.youtube.com/watch?v=aSzM42_3haI) were read in full; its picture was not studied.
- **Motion:** the pose changes in 1 or 2 frames after a small dip, then holds. Big head tilts, one finger up.
- **Face:** a clenched grin between words, eyes huge or shut tight, 3 or 4 mouths.
- **Delivery:** about 5 beats a second, 2 to 8% pauses, all under 0.4 s, 9 to 13 semitones, always loud.
- **Drawing:** thick even outline, head as big as the body, huge touching oval eyes, tiny hands.
- **Speech:** a mix: everyday Egyptian with formal words (مستند قانوني, وثيقة) for the joke.
- **Still missing:** how the father and the teacher differ from Timmy.
- **Next time:** a clean copy, not one filmed from a TV, and the formal words, for which ق they use.

### Hercules

Hades, Egyptian dub. Studied 2026-12-23.

- **Watched:** [Hades loses it](https://www.youtube.com/watch?v=Q7c-h4rPStg), 56 s.
- **Motion:** hands drawn in and almost still for 0.7 s, arms thrown wide in 0.15 to 0.3 s, held for 1 s, gathered back over 0.8 s.
- **Face:** narrow eyes under flat brows, then round eyes, brows in a V, bare teeth.
- **Delivery:** 4.5 beats a second, 20% pauses of 0.3 to 0.8 s, about 21 semitones: quiet and tight, then a shout.
- **Drawing:** tapering curved lines, S-shaped bodies, sharp brows, long pointed fingers.
- **Speech:** not studied. The video has no captions.
- **Still missing:** speech, and every character but Hades.
- **Next time:** [Hades and Meg](https://www.youtube.com/watch?v=JOWlatqQrU8), 2:10, for quiet talk between two.

### Aladdin

Aladdin and the Genie, Egyptian dub. Studied 2026-12-23, text read 2026-12-24.

- **Watched:** [مقدرش أديك حريتك](https://www.youtube.com/watch?v=Gy4aBuDp01Y), 55 s (captions read), and the song from
  *The Return of Jafar*, [يا جني يا خيبان](https://www.youtube.com/watch?v=9fDaJomm3m8), looked at briefly.
- **Motion:** a new pose every 0.6 to 1 s, and the move takes most of that. The head arrives before the hands. Sad: the head hangs.
- **Face:** eyes shut for 0.35 s on a hard word, then one brow up; a lopsided mouth. Sad: eyes shut for over 1 s, brows that peak.
- **Delivery:** sad scene only: 3.4 to 4.4 beats a second, 33% pauses up to 1.2 s, about 14 semitones.
- **Drawing:** as Hercules: curves that taper, one body colour with a darker shade.
- **Speech:** an apology and a refusal, in plain Egyptian: short sentences, the reason first.
- **Still missing:** the Genie when he is happy, his fast delivery and his changes of voice.
- **Next time:** a happy Genie scene without a song.

### Tarzan

Tarzan and Jane, Egyptian dub. Studied 2026-12-23, text read 2026-12-24.

- **Watched:** the first meeting, in the rain: [طرزان بيقابل جين لأول مرة](https://www.youtube.com/watch?v=hthRCYPpv3w), matched to the notes by its scene
  (captions read in full).
- **Motion:** hands by the chin and chest, tilted heads, long looks before a word.
- **Face:** changes every 0.2 to 0.4 s, uneven brows, a small round mouth.
- **Delivery:** Jane 4 beats a second with 38% pauses; Tarzan 1.6 with 47%, up to 2.9 s.
- **Drawing:** natural proportions, angular face planes, soft light.
- **Speech:** Jane repeats when she is nervous and corrects herself in the middle of a sentence (قصدي). Many negatives with ش.
- **Still missing:** Tarzan speaking whole sentences.
- **Next time:** the scene where Jane teaches him: a teacher, a pupil and repeated words.

### Monsters, Inc.

The Yeti, Mike and Sulley, Egyptian dub. Studied 2026-12-23, text and sound 2026-12-24.

- **Watched:** [the Yeti's cave](https://www.youtube.com/watch?v=y3cSKb062KQ), 2:36 (captions read in full, sounds measured).
- **Motion:** the Yeti never stops: one hand by the chest, a swaying body. Mike stands still and moves one hand a little.
- **Face:** the Yeti smiles with the upper teeth all the time. Mike shuts the eye at each new phrase, opens it wide, then lets the lid drop.
- **Delivery:** the Yeti 6 beats a second, 7% pauses, 10 semitones; Mike 3.4, 34% pauses, 14 semitones.
- **Drawing:** 3D, one simple body shape, very large or small close-set eyes.
- **Speech:** the clearest voices of all the titles, and the best scene to measure. The Yeti tells a story
  warmly, with أصل and يعني as he looks for words.
- **Still missing:** Sulley, and any scene in daylight at work.
- **Next time:** a scene without music, to measure doubled letters.

### Recess

*الفسحة*. Studied 2026-12-23.

- **Watched:** [the first episode, in English](https://www.youtube.com/watch?v=-UtUuT8AJjQ), for motion only. No Egyptian episode would play.
- **Motion:** one open palm held for over 2 s while the head bobs with the words; the change takes 0.25 s.
- **Face:** not studied up close.
- **Delivery:** not studied.
- **Drawing:** thin rough outline, one strong shape per head, small dot eyes, muted colours.
- **Speech:** not studied. Another clip found is in formal Arabic, not Egyptian: do not learn speech from it.
- **Still missing:** the face, the delivery and the Egyptian speech.
- **Next time:** ask Mostafa for a link to an Egyptian episode.

## How a title is studied

1. Search YouTube for the Egyptian dub (مصري) and write the link here **first**. Dubs named فصحى are formal Arabic.
2. Draw frames on a sheet in the page: one every few seconds to find the talking, then 12 to 25 a second for the arms and the mouth.
3. Measure the sound in the page: beats, pauses, range.
4. Open the transcript for the words, and the captions' own word times to find one word.
5. To check a letter, look at the energy above 4.5 kHz: a hiss of 60 ms or more is س, a silence and a short burst is ت.
6. Close the page. Nothing is saved but the notes.

A new title gets the same entry, a row in the table above, and its words in the speech list.
