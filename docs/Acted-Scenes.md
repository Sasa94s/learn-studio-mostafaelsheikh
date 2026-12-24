# Acted Scenes

Teach something through a short scene that people act: a father and his son, two people from two
countries, a customer and a waiter. A situation, a misunderstanding, a joke, and the information
right after the laugh. The studio draws the people, gives each one a voice, moves the camera and
keeps the timing. Everything runs on the device, offline.

_Last reviewed: 2026-12-23._

## Make one

1. Open **Window > Acted scene**, or **Change template… > Acted scenes…**.
2. Pick a template. It comes as a new scene after the open one, with a full script in Egyptian
   Arabic, and the lines get their voices by themselves. **Start your own** gives two people and no
   lines.
3. Change the lines, or paste a whole script. Press Play.

Every change is one Undo step. The tips at the top of the panel say what would make the scene teach
better: no line with the information, a joke too far from it, a line too long for the audience,
somebody who never speaks, a scene that runs long. They never stop anything.

### Templates

| Template | For | Good for |
| --- | --- | --- |
| **Parent and child** (أب بينصح ابنه) | Children | Advice for children and the family |
| **Two people from two countries** (اتنين من بلدين) | Adults | A misunderstanding between two places that is really a technical one |
| **The expert and the know-it-all** (الخبير وأبو العرّيف) | Adults | Correcting a wrong idea many people have. The presenter plays the expert, as their Cartoon version. |
| **Customer and waiter** (الزبون والجرسون) | Adults | Explaining a technical part with something from daily life |
| **Job interview** (مقابلة شغل) | Adults | Good habits at work, and questions that come up in interviews |
| **Detective and the bug** (المحقق والمشكلة) | Adults | Finding the cause of a problem step by step |
| **Things that talk** (الأجهزة بتتكلم) | Teens | Showing how two parts of a system work together, as if they were people |
| **Doctor and patient** (الدكتور والمريض) | Adults | Symptoms, diagnosis, then the treatment and its side effect |
| **Me from tomorrow** (أنا من بكرة) | Adults | What you would tell yourself before the mistake |
| **In court (three people)** (محكمة) | Adults | Two sides of a question, and a verdict |
| **Wrong way, right way** (الغلط والصح) | Adults | The same moment played twice, so the difference is seen |
| **Phone call (split screen)** (مكالمة تليفون) | Adults | Two people in two places. Good for safety and customer support. |
| **Grandparent and grandchild** (الجد والحفيدة) | Children | Why things happen, for curious children |
| **Two presenters** (اتنين بيقدّموا) | Adults | Explaining to the camera in turns, like news anchors. Turn on **Listen to the speaker** for it. |

### Settings

| Part | What can be changed |
| --- | --- |
| **Scene** | Who it is **for** (children get slower speech, longer pauses and bouncing subtitles), the **camera** (film cuts with a close-up on the joke, sliding to who speaks, or the whole scene), the **place** (home, office, café, classroom, street, server room, court, clinic, or the preset's own background), a **split screen** for a phone call, names over the subtitles, the card that shows **the information** while it is said, whether people **laugh, gasp and sigh out loud**, and the **pace of the explanation** against the acting. |
| **Cast** | Up to four people, from left to right. Twenty ready people, or your own mix of age, build, hair, head cover, beard, clothes, what they hold, glasses and colors. How lively they are. **The presenter** can play one part, with any [acting style](Cinematic-Animation.md#acting-styles), as their Cartoon version or as the picture on the stage (see [The presenter's part](#the-presenters-part)). |
| **Voice** of each person | The lesson's narrator, higher or lower and faster or slower, or another voice installed in the [Voice Engine](Voice-Engine.md). The presenter's part has the owner's own voice (see [Voices](#voices)). A child sounds higher and an elder lower from the start. |
| **Lines** | Who says it, what it does (setup, problem, joke, reaction, turn, explanation, the information, recap), the mood, the hands, to the others or to the viewer, the quiet after it, and the [sound](Reaction-Sounds.md#in-an-acted-scene) in that quiet. |
| **Whole script as text** | Shows the script and takes a new one. |

### The script as text

One line each, `name: what they say`. What is in brackets is a direction and is not said:

```text
آدم: (مستغرب) هو الراوتر بيزعل؟
الأب: [إفيه] (بيضحك) لما تقفله في نص الماتش، آه!
الأب: [شرح] كل جهاز في البيت بيبعت للراوتر الأول، والراوتر يبعت للإنترنت.
الأب: [معلومة] (للكاميرا) الراوتر بيوصّل أجهزة البيت بالإنترنت.
```

Names that are not in the cast take the parts nobody speaks any more. Lines that did not change keep
their speech. **Copy the writing brief** makes a text for any writing assistant: the scene's shape,
these people, the topic, the audience's limits, and this format. The studio sends nothing itself.

### Mix it with the rest

It is a normal scene on the [Timeline](Timeline.md). Add music, a [reaction sound](Reaction-Sounds.md), titles or
[effects](Cinematic-Animation.md); what you add moves with the line it was put on when the lines get
longer or shorter. A zoom of your own from the [Motion](Motion.md) panel replaces the scene's camera
while it lasts; **Focus on a character** there goes in on one person. The export is the usual one, vertical 9:16 included.

## Rules

- The joke comes from the topic and serves the information. The laugh is at the situation, never at
  somebody's nationality, accent, religion or looks. The templates follow this and the brief asks for it.
- The characters are the studio's own drawings. No existing cartoon character, voice or picture is copied.
- Hands stay out of the head, the body, each other and the next person, unless the move means to touch.
- No hand is cut by the edge of the frame in any shot: the arm bends a little more, and the person, the
  camera and the place stay as they are ([Whole hands](Motion-Capture.md#whole-hands)). The drawn people do
  the same (`handsIn` in `draw.ts`).
- A person is the same avatar, in the same size, in every scene, shot and frame size.
- A real person's face is never changed. Their Cartoon version talks and acts instead, and a photo only
  sways and breathes as a whole.
- Colors come from a fixed list of warm tones, so no neon gets in.
- No voice is picked for anyone but the narrator Mostafa chose. Another one is used only when the author picks it.
- The badge and the lockup are drawn last, as everywhere.

## Why it teaches

- Students who watched videos of a tutor and a learner talking learned more than those who watched the
  same content as a lecture. They followed the learner, above all where the learner was wrong and was
  corrected ([Chi, Kang and Yaghmourian, 2017](https://education.asu.edu/sites/default/files/lcl/why_students_learn_more_from_dialogue.pdf);
  small groups). So the templates let somebody be wrong first, and say it back in their own words last.
- Advice for teaching with comedy: keep it to 3 to 5 minutes, build the joke into the concept, and let
  the laugh and the understanding come together
  ([AACSB, 2021](https://www.aacsb.edu/insights/articles/2021/07/using-comedy-to-teach-serious-business); an opinion piece).

## How it fits together

`Scene.skit` holds the cast, the choices and the lines. It is the only thing saved. The captions and
the speech on the timeline are made from it; the camera, the acting and the card are not clips but
worked out from the lines at the time that is drawn, so they follow every change.

| File | What it does |
| --- | --- |
| `types/skit.ts` | The scene, and what is drawn at a moment. |
| `lib/skits/templates.ts` | The templates with their scripts. |
| `lib/skits/skit.ts` | Checks stored scenes; reads and writes scripts; tips; the writing brief. |
| `lib/skits/edit.ts` | Changes to the cast and the lines. |
| `lib/skits/scene.ts` | Places the lines on the timeline and moves what the author added with them. |
| `lib/reactions/skitSounds.ts` | The laughs, gasps and sighs between the lines. |
| `lib/skits/acting.ts`, `stagePlan.ts` | Faces, hands, gaze, camera and card at a time, with no memory. |
| `lib/skits/looks.ts`, `figure.ts`, `places.ts`, `draw.ts` | The people, how they are drawn, the places, and the whole picture (Canvas 2D). |
| `components/skits/` | The panel. |

`lib/cinema/compile.ts` puts it in the project manifest and `lib/cinema/compositor.ts` draws it, for the
stage and the export alike. `lib/voice/narration.ts` says each line in its person's voice.

To add a template, add an entry to `SKIT_TEMPLATES`: the tests check that its script is read back the
same and that no tip is left.

## Acting and telling

A scene has three ways of speaking, so the viewer hears when the lesson starts and what to take away:

- **Acted**: setup, problem, joke, reaction and turn, at the person's own pace.
- **Told**: **Explanation**, slower (0.8 of the acting from the start, 0.75 to 1
  under *Scene*) and with stops at least 1.75 times as long. The hands get calmer and the others listen.
- **Won over**: **The information** and the **Recap** after it promote the idea. The information stays slower
  than the acting, with a longer stop before the words that matter; the recap runs a little faster. The
  voice rises and falls 1.45 times as far, a raised finger opens into wide arms, the listener smiles and the
  camera comes closer. *Scene > Exciting ending* turns it off, and then the information is told and the
  recap is acted.

After the laugh somebody asks what the viewer is asking, two to four Explanation lines answer it one step
at a time with an example, and the information stands alone in one line. A tip says when a scene gives its
information with no explanation. `deliveryOf` in `lib/skits/skit.ts` holds the numbers, and
`lib/audio/intonation.ts` widens the melody in the finished speech without changing whose voice it is or
when the words are said. The owner's trained voice comes after it, so it says the wider melody too.

## The camera and who is in the picture

A person leaves the picture only because the frame moved past them, or at a cut. They never vanish while the
camera moves. Until 2026-12-24 everyone but the nearest was hidden once the zoom passed 1.3, which showed in
the closing zoom of every template. The close-up now works out how near it must go for the frame to leave the
others out. `skits.test.ts` checks every template with every camera in 16:9, 1:1 and 9:16.

Two options under *Scene* set where people look. Both are off until they are turned on, and each asks who does it.

- **Look at the zoomed character** (`lookAtZoom`): while the camera goes to one person, the others picked turn
  their heads and eyes to them as long as the frame still has them. It works on the scene's own zooms (the
  closing one, and the camera that follows the speaker) and on a [Focus on a character](Motion.md#zoom-and-pan) clip.
- **Listen to the speaker** (`listen`, `lib/skits/listen.ts`): for people who explain to the camera in turns.
  Whoever is silent turns to the speaker 0.45 s after they begin, eyes first, with the mouth shut. In a long
  line they look back at the camera for 1.5 s, and nod slowly. They face the camera again just before their own
  line, and after the last one. **Looks back at the camera** and **Nods** set how often, from never to whenever
  there is time. The times come from a [real newscast](Cartoon-Studies.md#two-anchors-in-a-newscast). The
  template **Two presenters** is made for it.
- When the presenter turns to look or listen, the face moves as [a drawn one does](Cartoon-Studies.md#how-a-face-turns):
  eyes first, a blink in the middle and a small dip of the head.

## Voices

- **The presenter's part** is in the owner's own voice: the one picked for the lesson, with its trained
  voice, or else their first own voice. With none on this device it is the default narrator.
- **Everyone else** keeps the default narrator at their own pitch, also when the lesson is in the owner's
  voice. A caption's own [voice settings](Voice-Engine.md) still win.

The narrator copies the calm recording it was made from. Punctuation moves its tone a little; a shout or a
whisper needs a recording that has one. Laughs, gasps and sighs are [recordings of real
people](Reaction-Sounds.md#in-an-acted-scene), placed in the quiet between the lines.

## The presenter's part

**Shown as**, under *Look and voice of*, says who the audience sees:

- **Their Cartoon version** (from the start): the preset's Cartoon avatar, whatever the stage shows. The
  Cartoon presenter that comes with the studio is a 3D model, so the lips follow the words, the eyes blink
  and the head, body and hands act in the chosen style. A Cartoon avatar with only a picture moves less.
- **The picture on the stage**: with the Real presenter this is a photo. It sways and breathes as a
  whole, and its lips stay still, because a real person's face is never changed. For a Real presenter
  who talks, record a video of the lines.

The choice is `asOnStage` on the cast member of each scene, and nothing else picks who plays the part. The
avatar on the stage steps in only when there is no other one to play it. `loadActor` in `lib/avatars/loadPerformer.ts` makes the
Cartoon version ready for the final picture, the export, a live and a post.

## Sample videos

In the Claude project's files, in `learn-studio/acted-scenes/`. Made with the studio's own export, with
the real [Voice Engine](Voice-Engine.md): the default narrator plays everyone, each at a pitch of their own.
The voice is for drafts, so these are not for publishing.

| File | What it shows |
| --- | --- |
| `acted-two-countries.mp4` | Two people from two countries, time zones |
| `acted-expert-and-know-it-all.mp4` | The presenter's Cartoon version playing the expert beside a drawn character |
| `lips-and-zoom/expert-look-off.mp4`, `expert-look-on.mp4` | The same expert scene with the repaired letters and closing zoom, without and with **Look at the zoomed character** |
| `lips-and-zoom/presenters-listen-off.mp4`, `presenters-listen-on.mp4` | The same two explaining to the camera, without and with **Listen to the speaker** |
| `acted-parent-and-child-vertical.mp4` | Parent and child, 9:16, with children's subtitles |

These have no laughs. `learn-studio/reactions/` has the first and the last again with a laugh of the library mixed
into the quiet after the joke.

## Limits

- The narrator does not act strong feelings by itself (see [Voices](#voices)).
- One narrator with a changed pitch plays everyone until more voices are installed.
- The people stand in place. They do not walk, sit or hand things over.
- No music comes with a template.

Tests: `lib/skits/skits.test.ts`, `lib/skits/sameAvatar.test.ts`, and the real app in
[Acted scenes, end to end](Testing.md#acted-scenes-end-to-end).
