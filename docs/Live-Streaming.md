# Live Streaming

Go live from the studio on several platforms at the same time: YouTube, a Facebook Page,
Instagram, X, and any other platform that takes RTMP (Twitch, LinkedIn, TikTok, Restream). You
choose the platforms for each live. The stream goes straight from the Mac to each platform, with
no paid service in between.

Live streaming works in the **Mac app** only. A browser cannot open the RTMP connections that the
platforms need, so on the website the panel says to use the Mac app.

_Last reviewed: 2026-12-22._

## Go live

Open **Window > Live stream** on the Stage Canvas.

1. **Picture and sound.** Pick the camera, the microphone and a screen or window, then press
   **Show the picture**. Only you see it. The open project's stage is always there to show.
2. **Platforms.** Tick the platforms for this live. All of them start unticked each time the app
   opens, so a live never goes somewhere because of an old choice. For YouTube and Facebook, pick
   an account connected in [Publish](Social-Publishing.md) or paste a stream key. The others take a server address and a stream key.
3. Give the live a title and say who can watch, for the platforms that use a connected account.
4. Press **Test my upload** and check that the internet fits ([below](#upload-speed)).
5. Press **Go live on…**. The panel lists every platform, account and audience, and asks once
   more. Nothing is public before the second press.

While live, a bar at the bottom of the window shows the time and how many platforms are
connected, with mute, **Break** and **End**. It stays when the panel is closed.

| During the live | What it does |
| --- | --- |
| Stage, Screen | Switch what viewers see next to the camera. |
| Play lesson | Plays the open lesson's captions and animations on the stage in the live. |
| Layout, Swap sides | The recording layouts: content only, content focused, balanced, camera focused, camera only. |
| Starting soon, Break | A holding screen («هنبدأ حالًا» or «راجعين بعد شوية»). The sound is off while it shows. |
| End here | Ends one platform; the others go on. |
| Try again | Connects a platform that failed, without touching the others. |

The live does not carry imported media layers of the stage yet, and it keeps no local copy: use
the platform's own recording.

## What each platform needs

Rules checked on 2026-12-22. Platforms change them, so check again if one refuses.

| Platform | Before the first live | How it starts | Picture |
| --- | --- | --- | --- |
| **YouTube** | A verified channel with [live streaming turned on](https://support.google.com/youtube/answer/2474026); the first time can take 24 hours. | From the studio with the connected account (public, unlisted or private), or a stream key. | Wide or upright |
| **Facebook Page** | A Page with at least 100 followers and an account at least 60 days old ([Meta](https://developers.facebook.com/documentation/live-video-api/getting-started)). The connected account must allow live video: press **Allow live video**. | From the studio with the connected account (public or unpublished), or a stream key. | Wide or upright |
| **Instagram** | A public account with at least 1,000 followers ([third-party guide](https://upstream.so/instagram-live-streaming/)). | Instagram has no way for apps to start a live. Copy the address and a new key from instagram.com each time, then press **Go live there** once the picture arrives. | Upright |
| **X** | Access to [Live Studio](https://help.x.com/en/using-x/live-studio). | X has no way for apps to start a live. Make a source once, keep its address and key, then start each live in Live Studio. | Wide |
| **Another platform** | An RTMP or RTMPS address and key. | As that platform says. | Wide or upright |

Facebook with a pasted key also needs **Go live** pressed in Live Producer. Personal Facebook
profiles work with a key only.

## Upload speed

Every platform gets its own copy from the Mac, so the upload adds up. The numbers include the
128 kbit/s sound and about 5% for the network itself.

| Quality | One platform | Two | Three | Four |
| --- | --- | --- | --- | --- |
| 1080p, 6 Mbit/s | 6.4 Mbit/s | 12.9 | 19.3 | 25.7 |
| 720p, 4 Mbit/s | 4.3 Mbit/s | 8.7 | 13.0 | 17.3 |
| 720p for slow internet, 2.5 Mbit/s | 2.8 Mbit/s | 5.5 | 8.3 | 11.0 |

A steady live should use at most about 70% of the measured upload, so four platforms at 1080p
want about 37 Mbit/s. **Test my upload** runs macOS's own `networkQuality` for about ten seconds
and says which quality fits. If none fits, pick fewer platforms, or send one stream to a relay
service such as Restream through **Another platform**, which then sends it on.

6 Mbit/s is the most Instagram takes, and all platforms of one shape share one encoded picture.
YouTube [recommends more](https://support.google.com/youtube/answer/2853702) for 1080p with H.264
(14 Mbit/s) and X recommends 12 Mbit/s; both accept less.

If the internet slows down during the live:

- one slow platform skips pictures by itself, and the others do not notice;
- when most platforms fall behind, the picture gets lighter for all, then climbs back after
  30 calm seconds;
- a lost platform connects again by itself for up to 3 minutes, then offers **Try again**.

## Safety

- Going live always asks twice, and an audience that is unclear is treated as private.
- Stream keys are kept encrypted with the macOS keychain in the Mac app's main process. The
  page can save a key and see that one is saved, never read it back. A changed server address
  needs the key again, so a key never goes to another server.
- Quitting the app during a live asks first. If the studio page crashes or reloads, the live ends
  after 20 seconds without a picture instead of hanging.
- The Mac does not sleep during a live, and the picture keeps its pace with the window hidden.
- Use the **Learn Studio** app for a real live. Learn Studio Preview reloads when the code
  changes; the reload after a merge waits for the live to end, but the page can still refresh by itself
  while the preview server updates.

## How it works

```mermaid
flowchart LR
  A[Stage, camera, screen] --> B[Scene canvas<br/>wide and/or upright]
  M[Microphone, Mac sound, lesson] --> E
  B --> E[WebCodecs<br/>H.264 + AAC, once per shape]
  E -->|IPC packets| D[Mac app main process]
  D --> Y[YouTube]
  D --> F[Facebook]
  D --> I[Instagram]
  D --> X[X]
```

| Part | Where |
| --- | --- |
| Platforms, upload numbers, adapting the quality | `frontend/src/lib/live/platforms.ts` |
| Picture layouts and holding screens | `frontend/src/lib/live/scene.ts` |
| Drawing, sound mix, encoding | `frontend/src/lib/live/engine.ts` |
| Panel, live bar, the one running live | `frontend/src/components/live/` |
| RTMP and RTMPS, one connection per platform | `desktop/src/live/rtmpClient.js`, `destination.js` |
| Making and ending YouTube and Facebook lives | `desktop/src/live/broadcasts.js` |
| Keys, session, watchdog | `desktop/src/live/service.js` |

The picture is encoded once for each shape, however many platforms use it, with a key frame every
2 seconds as YouTube asks. Connected accounts and their tokens come from
[Social Publishing](Social-Publishing.md) (`desktop/src/social/`). There is no bundled `ffmpeg`.

## Checked, and not

On Mostafa's Mac mini (M4 Pro, 2026-12-22) a live went to two local RTMP servers at once, wide and
upright at 1080p, encoded by the Mac's own H.264 and AAC encoders: about 30 pictures a second, no
gap over 40 ms, nothing dropped, also with the window hidden. The Mac's upload measured
41 Mbit/s, which is enough for four platforms at 1080p.

Still to check, in the installed app with macOS's permission for the camera and the microphone:

- the camera and the microphone in a live on the Mac (a test camera was used on Linux only), and
  sound that can be heard, since the test lesson was silent;
- a live on the real platforms. It was left out on purpose, because it would be public on Mostafa's
  accounts. Make the first one **Private** on YouTube.
