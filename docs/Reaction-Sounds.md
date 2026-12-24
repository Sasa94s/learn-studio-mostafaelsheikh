# Reaction Sounds

The sounds people make without words: laughs, gasps, sighs, applause. 55 short recordings of real
people come with the studio and work offline. Acted scenes use them by themselves, and any scene can
take one by hand.

_Last reviewed: 2026-12-23._

## Add one

1. Open **Window > Reaction sounds**.
2. Pick a kind, and who makes it: a woman, a man, a child or a group. **Hear** plays one.
3. **Add** puts it at the playhead, on a sound-effects track called *Reactions*. A second track is made
   when that place is taken.

It is a normal audio clip from there: move it, trim it, change its level, fades and pitch in
[Audio Editing](Audio-Editing.md), and it goes into every export.

| Kind | Who |
| --- | --- |
| **Laughs** | 11 of women, 11 of men, 5 of children, 3 of groups, from a small chuckle to a room laughing |
| **Surprise** | A woman, two men, a child, two groups |
| **Sighs** | Two women, three men |
| **Hmm and ahem** | A woman, two men |
| **Cheers and applause** | Five groups |
| **Aww** | A group |
| **Screams** | A man |
| **Yawns, sneezes, snores** | A woman, three men |

## In an acted scene

[Acted scenes](Acted-Scenes.md) work their sounds out from the script, as they do the faces:

| Moment | Sound |
| --- | --- |
| A line said laughing, the joke included | Its speaker laughs first, and then says it. |
| After the joke | Everybody who hears it laughs. If the next line's mood is surprised, worried or sad, that person gasps or sighs instead. |
| Before somebody answers in a mood | Surprised: a gasp. Worried or sad: a sigh. |
| Before and after Explanation and The information | No gasps or sighs. The lesson is told in peace. |

**Everybody has a laugh of their own.** For the whole scene, each person laughs with the recordings of one
real person that nobody else in the cast has, at a pitch at least two semitones from the others of the same voice
(`ownLaughs`). The same recording is never played twice the same way in a scene, also when the author picks it by
hand: the second time it is a little higher or lower.

**Every laugh that is seen is heard.** The faces and the sounds ask the same place who laughs
(`lib/skits/laughs.ts`), the camera cuts to the person for it, and a laughing face calms down by the end of
its line. A test samples the faces in every template and fails on a laugh without a sound.

- The recording suits the person (woman, man, child, or a group when several laugh) and the length of the quiet. A gasp or a sigh is not
  repeated while there is another one.
- A sound is only ever in the quiet after a line, never over words. A laugh gets a little over a second, also
  where the script leaves less. Other sounds never make a scene longer, unless the author picked them by hand.
- **Sound after it**, on each line, changes it: *Automatic*, *No sound*, or any sound of the library. A picked
  one gets the room it needs before the next line.
- **People laugh, gasp and sigh out loud**, under *Scene*, turns them all off.
- A level set on a sound stays while the line keeps that sound. Sounds the author added to the track stay,
  and a locked track is never touched.

## Where they come from

Every recording was released by its author under **CC0** (public domain), so a lesson can be published and
sold with it and no credit is due. They are from Freesound, found through
[FSD50K](https://zenodo.org/records/4060432), a research set that keeps each recording's licence.
`frontend/public/reactions/NOTICE.txt` lists the author, the page and the SHA-256 of each file.

They are recordings and not generated, so the "nobody's voice without a yes" rule for the
[Voice Engine](Voice-Engine.md) is met by the author's own release. No sound is taken from a film, a
cartoon or a show.

## Add to the library

Add the Freesound id to `PICKS` in `scripts/reactions/build.py` and run it:

```bash
pip install numpy && python3 scripts/reactions/build.py
```

It downloads the recording, stops if it is not CC0, cuts the silence, evens the level by kind and size,
and writes the MP3, the notice and `sounds.json`. It needs `ffmpeg`. Listen to the new sound before
committing it. A changed file gets a new id, so a project that used the old one loses that sound: add a
new entry instead of changing one that has shipped.

## How it fits together

| File | What it does |
| --- | --- |
| `scripts/reactions/build.py` | Makes the files and the list. |
| `frontend/public/reactions/` | The 55 MP3 files (1.3 MB) and the notice. |
| `lib/reactions/library.ts` | The list, and adding one to a scene. |
| `lib/skits/laughs.ts` | Who laughs after a line, for the faces and the sounds. |
| `lib/reactions/skitSounds.ts` | Which sound an acted scene has after a line. |
| `lib/media/localStore.ts` | Finds a bundled sound by its `mediaId`, as if it were a file on the device. |
| `components/reactions/` | The panel, and the pick on an acted scene's line. |

A clip keeps only the sound's `mediaId` and SHA-256, like any recording. An acted scene keeps `sound` on a
line the author changed and `sounds: false` when they are off; the clips are made again from the script.

## Limits

- The sounds were chosen by the raters' labels and checked by a sound classifier and by measurement. Mostafa
  got the first 47 in one numbered video, liked the result and named none to drop (2026-12-24). The 8 laughs added
  after that are new to them.
- There is no child's sigh, so a sad child stays silent.
- The mouth follows the mood of the line, not the shape of the laugh.
- A project opened in a version older than this feature does not find these sounds.

Tests: `lib/reactions/reactions.test.ts`, and the real app in
[Acted scenes, end to end](Testing.md#acted-scenes-end-to-end).
