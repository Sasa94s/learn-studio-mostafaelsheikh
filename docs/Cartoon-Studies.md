# Cartoon Studies

What was watched, what was seen, what the studio took from it, and what to look for next time. One
entry per cartoon or film that Mostafa names, so a second look starts from here and not from zero.

_Last reviewed: 2026-12-24._

## Rules

- **Before watching:** read the title's entry, above all **Still missing** and **Next time**.
- **Choose the video first, by its picture.** Look at a few frames before studying anything, and reject a
  video that was filmed from a TV or a screen, is tilted, cropped, stretched, blurred or mirrored, has a
  frame or large text over it, or drops frames. Compare several copies, take the cleanest one that is really
  Egyptian, and write in the entry why it was taken. With no clean copy, ask Mostafa for a link; do not study a bad one.
- **After watching:** add the date, the video's link and the seconds watched, then fill the five
  parts: motion, face, delivery, drawing, speech. An empty part is written as "not studied".
- Take every useful preset: motion, face, delivery and, for original looks, the drawing style.
- Watch only, in the browser. No video or sound is downloaded. No character, picture, voice, line or gesture is
  copied, and no actor's voice is kept, used as a clip or trained on.
- **Every sheet of frames that was captured is kept and listed** under its title as a reference, with
  its video, its seconds and what it shows. The 52 sheets are in the private project files, in
  `learn-studio/cartoon-studies/<title>/`. They are for study only: never in this repository, the app,
  a lesson, a template or an export, because the pictures belong to their owners.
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
| [Two anchors in a newscast](#two-anchors-in-a-newscast) | Yes | Yes | Not needed | Not needed | Not needed | *Listen to the speaker* |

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

### How a sentence ends

Mostafa heard النت and جهازك said slowly and heavily, with the letters pulled apart, at the end of two
sentences of the expert scene (2026-12-24). So the ends of sentences were measured in the dubs and in our lines with the same method.

| | Tarzan | Aladdin | Monsters, Inc. |
| --- | --- | --- | --- |
| Pieces of speech measured | 21 | 13 | 29 |
| Last beat compared with that speaker's usual beat | 1.16 times | 1.04 times | 1.07 times |
| Loudness of the last beat | 2 dB lower | about the same | about the same |
| Pitch at the end | about the same | 1 semitone lower | 1 semitone lower |

The numbers are middle values. The spread is wide: a quarter of the last beats were 1.3 to 1.8 times the usual one.

**The cause is a silence inside the word, not a long vowel.** A ك or ت closes the mouth, then opens with a small burst:

| Ending | Silence before the last letter | The burst, below the vowel |
| --- | --- | --- |
| Dubs: العفريت، بانت، بيهمك، عملاق | 60, 100, 160 and 160 to 180 ms | 10 to 22 dB |
| Dubs: قلت، اصحاب، حبوب، الشحط | the last letter is closed with no clear burst | none |
| Ours: النت، end of "مش عن النت" | **about 300 ms** | about 13 dB |
| Ours: جهازك، end of "اللي هي جهازك" | **about 240 ms** | about 17 dB |
| Ours: جهازك and النت in the middle of a sentence | 50 to 120 ms | |

- **Calm and lively.** Lively talk (Jane shouting) ends at full strength. Calm talk (Jane telling her
  story, Aladdin's confession) ends 6 to 8 dB softer and up to 4 semitones lower, without a longer last beat. The calm part rests on 13 pieces only.
- **For the narrator:** keep the silence before a last ك، ت، ق near 80 ms and never above 160 ms. Shorten
  the silence only, not the vowel or the burst. Make a fact slower with pauses between phrases, never inside the last word.
- **How sure:** the silences are measured, on few words and only in Monsters, Inc., whose sound is the
  clearest. Beats, pitch and loudness are rougher: there is music, and pieces were split by silence, so one can hold two speakers.
  Length of the last word by letters was dropped, because the captions' word times are too loose after a pause.
- **Not measured:** Hercules, which has no captions and no confirmed Egyptian speech. No sound was kept.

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

**References**, in `krombo/`:

| Sheet | From | Seconds | Shows |
| --- | --- | --- | --- |
| `ep9-overview-30-510s.jpg` | [episode 9](https://www.youtube.com/watch?v=o9eBo3HoCSo) | 0:30 to 8:30, every 20 s | Drawing, cast and rooms |
| `ep9-krombo-talking-448-451s.jpg` | [episode 9](https://www.youtube.com/watch?v=o9eBo3HoCSo) | 7:28 to 7:31, every 0.08 s | Pose, hold, mouths |
| `ep9-arm-move-450-452s.jpg` | [episode 9](https://www.youtube.com/watch?v=o9eBo3HoCSo) | 7:30 to 7:32, every 0.04 s | Motion: the arm crosses in 4 frames |
| `ep9-krombo-close-up-411-415s.jpg` | [episode 9](https://www.youtube.com/watch?v=o9eBo3HoCSo) | 6:51 to 6:55, every 0.08 s | Face: lids, brows, slow blink |
| `ep9-family-at-table-270-275s.jpg` | [episode 9](https://www.youtube.com/watch?v=o9eBo3HoCSo) | 4:30 to 4:35, every 0.12 s | Motion: open hands, still listeners |
| `ep9-man-in-red-vest-507-512s.jpg` | [episode 9](https://www.youtube.com/watch?v=o9eBo3HoCSo) | 8:27 to 8:32, every 0.12 s | Motion of a second character |
| `laundry-overview-3-148s.jpg` | [مين اللي سرق الغسيل](https://www.youtube.com/watch?v=gpa3FWp30vQ) | 0:03 to 2:28, every 5 s | Drawing, cast |
| `laundry-overview-20-148s.jpg` | [مين اللي سرق الغسيل](https://www.youtube.com/watch?v=gpa3FWp30vQ) | 0:20 to 2:28 | Same, later look |
| `laundry-krombo-116-120s.jpg` | [مين اللي سرق الغسيل](https://www.youtube.com/watch?v=gpa3FWp30vQ) | 1:56 to 2:00, every 0.08 s | Motion and mouths |
| `laundry-woman-at-window-36-42s.jpg` | [مين اللي سرق الغسيل](https://www.youtube.com/watch?v=gpa3FWp30vQ) | 0:36 to 0:42, every 0.12 s | Motion of a woman |
| `laundry-woman-in-red-96-102s.jpg` | [مين اللي سرق الغسيل](https://www.youtube.com/watch?v=gpa3FWp30vQ) | 1:36 to 1:42, every 0.12 s | Motion of a woman |

### Hamoksha

*حموكشة*, Egyptian flat 2D cartoon. Studied 2026-12-23, text read 2026-12-24.

- **Watched:** [اول ليلة في رمضان](https://www.youtube.com/watch?v=_OcyyjPDlJA) and a second episode **whose
  link was not written down**: at home, then a carpenter's workshop, then a street of antique shops, over 8 minutes.
  For speech, the captions of [ضياع فلوس الدروس](https://www.youtube.com/watch?v=Nk03USiOxKo) were read in
  full; its picture was not studied. It was first taken for the second episode, but its scenes do not match the sheets.
- **Motion:** body and arms almost still. The head tilts in about 0.4 s and stays.
- **Face:** wide eyes that shut at once in a blink. A few drawn mouths, changed every 2 frames or more, nothing in between.
- **Delivery:** 4 beats a second, 24% pauses with stops of 1 to 1.8 s, about 9 semitones: dry.
- **Drawing:** flat cut-out, wide round eyes.
- **Speech:** the most everyday Egyptian of all the titles: money, school, food. Good for prices and counting.
- **Still missing:** the arms when a character is angry.
- **Next time:** scenes with money and numbers, to check how each number is said.

**References**, in `hamoksha/`:

| Sheet | From | Seconds | Shows |
| --- | --- | --- | --- |
| `ramadan-overview-5-237s.jpg` | [اول ليلة في رمضان](https://www.youtube.com/watch?v=_OcyyjPDlJA) | 0:05 to 3:57, every 8 s | Drawing, cast |
| `ramadan-bed-scene-60-64s.jpg` | [اول ليلة في رمضان](https://www.youtube.com/watch?v=_OcyyjPDlJA) | 1:00 to 1:04, every 0.08 s | Motion: still body, head tilt |
| `ramadan-mouths-and-blink-60-62s.jpg` | [اول ليلة في رمضان](https://www.youtube.com/watch?v=_OcyyjPDlJA) | 1:00 to 1:02, every 0.04 s | Face: drawn mouths, blink |
| `ramadan-kiosk-181-186s.jpg` | [اول ليلة في رمضان](https://www.youtube.com/watch?v=_OcyyjPDlJA) | 3:01 to 3:06, every 0.12 s | Motion with an object |
| `second-overview-20-484s.jpg` | second episode, link unknown | 0:20 to 8:04, every 16 s | Drawing, cast, and the way to find this episode |
| `second-close-up-131-135s.jpg` | second episode, link unknown | 2:11 to 2:15, every 0.08 s | Face |
| `second-two-at-shop-402-407s.jpg` | second episode, link unknown | 6:42 to 6:47, every 0.1 s | Motion: speaker and listener |

### Timmy Turner

*The Fairly OddParents*, Egyptian dub. Studied again from a clean copy on 2026-12-24.

- **Watched:** [حادثة تبادل](https://www.youtube.com/watch?v=aSzM42_3haI), 10:29, a direct copy of the broadcast at 24 frames a second:
  full frame, sharp lines, Egyptian. Picture, sound and captions all come from this one video.
- **Motion:** the eyes shut and the hands draw in for 2 to 4 frames, the new pose opens in 2 to 4 more, then it is held for
  1.2 to 1.4 s with only the mouth moving. An angry arm comes up in 6 frames, and the finger snaps out a moment later.
- **Face:** three looks, with nothing between them: **smug**, lids half down over a wide grin; **alarm**, round eyes
  and small clenched teeth; **delight**, eyes squeezed shut. A new mouth about every 2 frames, from 5 or 6 drawings:
  wide open with the tongue, a full clenched grin, the two front teeth alone, a small mouth to one side, shut.
- **Hands:** both palms open and low beside the body for a plea, hands on the cheeks for horror, one long pointed finger for an order.
- **Others:** the father laughs with his head back and a still body. The mother keeps her lids half down and moves one hand.
- **Delivery:** 10 to 13% pauses, nearly all under 0.55 s, about 14 semitones, about 3 clear beats a second. Two pieces, 28 and 20 s,
  with a stricter count of beats than in the other titles, so that number is not to be compared with theirs.
- **Drawing:** thick even outline, head as big as the body, huge touching oval eyes, brows that float over the hair, tiny hands.
- **Speech:** a mix: everyday Egyptian with formal words (مستند قانوني, وثيقة) for the joke.
- **Taken from the second look:** in **Wacky TV cartoon**, the smug look, the plea with open palms and the angry order are new, the
  eyes shut on most changes, and a pose is held longer.
- **Still missing:** the teacher, and which ق the formal words use.
- **Next time:** a scene of the teacher shouting, from a copy as clean as this one.

**References**, in `timmy-turner/`:

| Sheet | From | Seconds | Shows |
| --- | --- | --- | --- |
| `overview-8-619s.jpg` | [حادثة تبادل](https://www.youtube.com/watch?v=aSzM42_3haI) | 0:08 to 10:19, every 13 s | Drawing, cast |
| `timmy-smug-close-up-176-178s-every-frame.jpg` | [حادثة تبادل](https://www.youtube.com/watch?v=aSzM42_3haI) | 2:56 to 2:58, every frame | Face: every mouth and lid drawing |
| `timmy-smug-close-up-176-183s.jpg` | [حادثة تبادل](https://www.youtube.com/watch?v=aSzM42_3haI) | 2:56 to 3:03, every 1/8 s | Face: smug look, then wide eyes; Cosmo talking |
| `open-palms-329-331s-every-frame.jpg` | [حادثة تبادل](https://www.youtube.com/watch?v=aSzM42_3haI) | 5:29 to 5:31, every frame | Motion: eyes shut, hands drawn in, palms thrown open |
| `plea-329-336s.jpg` | [حادثة تبادل](https://www.youtube.com/watch?v=aSzM42_3haI) | 5:29 to 5:36, every 1/8 s | The same plea, then hands on the cheeks |
| `vicky-point-513-515s-every-frame.jpg` | [حادثة تبادل](https://www.youtube.com/watch?v=aSzM42_3haI) | 8:33 to 8:35, every frame | Motion: the arm comes up and the finger snaps out |
| `order-and-point-511-518s.jpg` | [حادثة تبادل](https://www.youtube.com/watch?v=aSzM42_3haI) | 8:31 to 8:38, every 1/8 s | The order in its scene |
| `contract-point-56-63s.jpg` | [حادثة تبادل](https://www.youtube.com/watch?v=aSzM42_3haI) | 0:56 to 1:03, every 1/8 s | Motion: a finger follows the words; the father laughs |
| `parents-63-75s.jpg` | [حادثة تبادل](https://www.youtube.com/watch?v=aSzM42_3haI) | 1:03 to 1:15, every 1/6 s | The father and the mother talking |

**Not to be learned from:** the first look, on 2026-12-23, used an episode someone had filmed from a TV screen: tilted,
blurred, and with false colours. Mostafa called it the worst video to learn from. Its 6 sheets are kept apart in
`timmy-turner/not-for-learning-filmed-from-tv/`, only as a record of the mistake.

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

**References**, in `hercules/`:

| Sheet | From | Seconds | Shows |
| --- | --- | --- | --- |
| `overview-1-53s.jpg` | [Hades loses it](https://www.youtube.com/watch?v=Q7c-h4rPStg) | 0:01 to 0:53, every 1.8 s | Drawing |
| `hades-quiet-11-18s.jpg` | [Hades loses it](https://www.youtube.com/watch?v=Q7c-h4rPStg) | 0:11 to 0:18, every 0.17 s | Motion: hands drawn in |
| `arms-wide-23-29s.jpg` | [Hades loses it](https://www.youtube.com/watch?v=Q7c-h4rPStg) | 0:23 to 0:29, every 0.14 s | Motion: the burst and the gather |
| `faces-25-34s.jpg` | [Hades loses it](https://www.youtube.com/watch?v=Q7c-h4rPStg) | 0:25 to 0:34 | Face: brows, bare teeth |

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

**References**, in `aladdin/`:

| Sheet | From | Seconds | Shows |
| --- | --- | --- | --- |
| `sad-overview-1-53s.jpg` | [مقدرش أديك حريتك](https://www.youtube.com/watch?v=Gy4aBuDp01Y) | 0:01 to 0:53, every 1.8 s | Drawing, hanging head |
| `genie-43-49s.jpg` | [مقدرش أديك حريتك](https://www.youtube.com/watch?v=Gy4aBuDp01Y) | 0:44 to 0:49, every 0.14 s | Motion: head before hands |
| `genie-and-aladdin-10-17s.jpg` | [مقدرش أديك حريتك](https://www.youtube.com/watch?v=Gy4aBuDp01Y) | 0:10 to 0:17, every 0.16 s | Motion of two |
| `faces-2-22-43s.jpg` | [مقدرش أديك حريتك](https://www.youtube.com/watch?v=Gy4aBuDp01Y) | 0:02, 0:22, 0:44 | Face: shut eyes, peaked brows |
| `jafar-song-overview-3-125s.jpg` | [The Return of Jafar song](https://www.youtube.com/watch?v=9fDaJomm3m8) | 0:03 to 2:05, every 4.2 s | Drawing, big poses |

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

**References**, in `tarzan/`:

| Sheet | From | Seconds | Shows |
| --- | --- | --- | --- |
| `overview-2-158s.jpg` | [the first meeting](https://www.youtube.com/watch?v=hthRCYPpv3w) | 0:02 to 2:38, every 6 s | Drawing, light |
| `113-121s.jpg` | [the first meeting](https://www.youtube.com/watch?v=hthRCYPpv3w) | 1:53 to 2:01, every 0.2 s | Motion: long looks, hands by the chest |
| `138-146s.jpg` | [the first meeting](https://www.youtube.com/watch?v=hthRCYPpv3w) | 2:18 to 2:26, every 0.2 s | Motion |
| `faces-117-127-145s.jpg` | [the first meeting](https://www.youtube.com/watch?v=hthRCYPpv3w) | 1:58, 2:07, 2:25 | Face: uneven brows, small mouth |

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

**References**, in `monsters-inc/`:

| Sheet | From | Seconds | Shows |
| --- | --- | --- | --- |
| `overview-2-147s.jpg` | [the Yeti's cave](https://www.youtube.com/watch?v=y3cSKb062KQ) | 0:02 to 2:27, every 5 s | Drawing |
| `yeti-41-48s.jpg` | [the Yeti's cave](https://www.youtube.com/watch?v=y3cSKb062KQ) | 0:41 to 0:48, every 0.16 s | Motion: never stops |
| `mike-135-142s.jpg` | [the Yeti's cave](https://www.youtube.com/watch?v=y3cSKb062KQ) | 2:15 to 2:22, every 0.16 s | Motion: almost still |
| `faces-43-135s.jpg` | [the Yeti's cave](https://www.youtube.com/watch?v=y3cSKb062KQ) | 0:43, 2:15 | Face: the smile, the one eye |
| `sound-pictures-8-words.jpg` | [the Yeti's cave](https://www.youtube.com/watch?v=y3cSKb062KQ) | 0:36 to 1:38 | Speech: pictures of the sound of تلات أيام (twice), في التلج, التلج, البقر القطبي, أنا مقدّر, دلوقتي, مدلّعين |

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

**References**, in `recess/`:

| Sheet | From | Seconds | Shows |
| --- | --- | --- | --- |
| `overview-90-1105s.jpg` | [first episode, English](https://www.youtube.com/watch?v=-UtUuT8AJjQ) | 1:30 to 18:25, every 35 s | Drawing, cast |
| `543-548s.jpg` | [first episode, English](https://www.youtube.com/watch?v=-UtUuT8AJjQ) | 9:03 to 9:08, every 0.12 s | Motion: the head bobs |
| `open-palm-298-303s.jpg` | [first episode, English](https://www.youtube.com/watch?v=-UtUuT8AJjQ) | 4:58 to 5:03, every 0.12 s | Motion: the held open palm |

### How a face turns

Compared across the sheets already here, 2026-12-24, for the presenter's turns to look or listen:

| Seen in | What the face does |
| --- | --- |
| Tarzan 1:58 to 1:59 | The eyes are at the new place first; the lids are shut in the frame where the head swings |
| Tarzan 2:07 to 2:08 (Jane) | Eyes shut through the middle of the turn, the chin down, then up on the other side |
| Krombo | A slow blink as the head turns |
| News On 6 | About 0.4 s, the head and hardly the shoulders |

`turnHead` (`lib/skits/focus.ts`) does the same: eyes first, lids shut in the middle, a small dip, a slight tilt at
the end. The head stops at about 29 degrees, so the far eye stays inside the face, and the eyes settle back
as it arrives. No drawing or look is taken.

### Two anchors in a newscast

Real people, not a cartoon: Mostafa asked that a silent presenter listens as news anchors do. Studied 2026-12-24.

- **Watched:** [News On 6 at 5p](https://www.youtube.com/watch?v=tqwghbVOEK0), 0:29 to 0:47 (two at a desk who
  speak in turns) and 18:07 to 18:17 (three who chat). Read from frames, without the sound.
- **Motion:** the silent one turns the head, hardly the shoulders, to the speaker 0.5 to 1 s after they begin. The
  turn takes about 0.4 s. She looks at him, then at the camera for about 2.5 s, then at him again, and faces the
  camera about half a second before her own words. He holds the look for 6 s without a break. The hands stay still.
- **Face:** calm, lips shut, no smile for serious news. The eyes stay on the speaker. In the chat all three smile.
- **Not seen:** a nod. The slow nods in the studio are our own choice, with a setting of their own.
- **Not taken:** the people, their looks, their set or their words.
- **Still missing:** the training videos of AWS that Mostafa named. The ones found show people in separate windows.
- **Next time:** ask Mostafa for a link to one of them.

**References**, in `newscast/`:

| Sheet | From | Seconds | Shows |
| --- | --- | --- | --- |
| `overview-2-107s.jpg` | [News On 6](https://www.youtube.com/watch?v=tqwghbVOEK0) | 0:02 to 1:47, every 3 s | Where the two are together |
| `two-anchors-29-47s.jpg` | [News On 6](https://www.youtube.com/watch?v=tqwghbVOEK0) | 0:29 to 0:47, every 0.5 s | Who looks where, and when |
| `listener-turns-30-35s.jpg` | [News On 6](https://www.youtube.com/watch?v=tqwghbVOEK0) | 0:30 to 0:35, every 0.12 s | Motion: how fast the head turns |
| `three-at-the-desk-1087-1097s.jpg` | [News On 6](https://www.youtube.com/watch?v=tqwghbVOEK0) | 17:55 to 18:36, every 1 s | Three people who chat |

## How a title is studied

1. Search YouTube for the Egyptian dub (مصري), compare the copies by the rule above, and write the link of the chosen one here **first**. Dubs named فصحى are formal Arabic.
2. Draw frames on a sheet in the page: one every few seconds to find the talking, then 12 to 25 a second for the arms and the mouth.
3. Measure the sound in the page: beats, pauses, range.
4. Open the transcript for the words, and the captions' own word times to find one word.
5. To check a letter, look at the energy above 4.5 kHz: a hiss of 60 ms or more is س, a silence and a short burst is ت.
6. Save each useful sheet in `learn-studio/cartoon-studies/<title>/` in the project files, named by what
   it shows and its seconds, and add its row to the title's **References**.
7. For how a sentence ends, measure the silence before the last letter (see [How a sentence ends](#how-a-sentence-ends)). Use a scene without music.
8. Close the page. No video and no sound is kept.

A new title gets the same entry, a row in the table above, and its words in the speech list.
