# Social Publishing

The **Publish** tab is one place for the owner's social media: write a post once, choose what
each platform gets, publish now or at a set time, and look after the posts that are already out.
Every connection is the platform's official way and costs nothing (Mostafa's decision, 2026-12-22).

## Platforms

Each has its own page with its features, limits and how to connect it.

| Platform | Posts to | Time kept by | Old posts | Comments | To connect |
| --- | --- | --- | --- | --- | --- |
| [Facebook](Social-Facebook.md) | Pages | Facebook | Read, edit, delete | Answer, like | Meta app, once |
| [Instagram](Social-Instagram.md) | Professional accounts | This Mac | Read, delete | Answer | With Facebook |
| [YouTube](Social-YouTube.md) | A channel | YouTube | Read, edit, delete | Answer | Google client, once |
| [LinkedIn](Social-LinkedIn.md) | Your profile | This Mac | Sent from here: edit, delete | No | A token every 60 days |
| [Threads](Social-Threads.md) | Your account | This Mac | Read, delete | Answer | A token, once |
| [Telegram](Social-Telegram.md) | A channel or group | This Mac | Sent from here: edit, delete | No | A bot's token |
| [Discord](Social-Discord.md) | A server's channel | This Mac | Sent from here: edit, delete | No | A webhook |
| [Mastodon](Social-Mastodon.md) | Your account | Your server | Read, edit, delete | Answer, like | Sign in |
| [Bluesky](Social-Bluesky.md) | Your account | This Mac | Read, delete | Answer, like | An app password |
| [WordPress](Social-WordPress.md) | Your site, as articles | Your site | Read, edit title, trash | Answer | Sign in |
| [DEV](Social-DEV.md) | dev.to, as articles | This Mac | Read, edit, unpublish | Read | An API key |
| [X](Social-X.md) | Its share page: you press Post | | | | Nothing |

## Who uses it, and where

Only the owner sees it (`social:publish`, [Authentication and Roles](Authentication-and-Roles.md)).
Connecting and posting happen in the [Mac app](Mac-App.md), which keeps the sign-ins. On the
website the same tab lets you write a post and see how each platform would split it, and
publishing is off.

It has four parts: **New post**, **Queue**, **All posts** and **Accounts**.

## New post

1. Write the **post text**. Any language; each account's box can have its own text instead.
2. Add pictures, videos and PDFs:
   - **From a project:** pick a saved project, or the one on the canvas. Take any scene or
     moment as a picture, as many as you like, or the project's video. Each project is its own
     file, so add from as many projects as you need. A project's video brings its subtitles. **File → Publish to Social Media…** opens
     the tab with the current project.
   - **From files:** pictures, videos, GIF, SVG, PDF, and `.lstudio` project files. A file the
     platforms do not take is converted on this device when the app can read it, and refused with
     the reason when it cannot (for example a PSD).
3. Give each picture a **caption** and a **description for screen readers** if you want, and a video
   a **title** and a **subtitles file** (`.vtt` or `.srt`). Only YouTube needs one of them: the title.
4. Under **Where it goes**, switch each account on or off, leave out items for it, and open its
   settings: its own text, its own time, and the options on that platform's page.
5. Read what each account will get. The studio lists the exact posts, what is wrong and what will be
   left out, before anything is sent.
6. Choose **now** or a **date and time**, then **Publish** or **Schedule**, and confirm.

Picking a project's video renders it on this Mac first, at 1080p. You can keep working on
other tabs while it renders. The draft is kept on this device until it is published. For
[X](Social-X.md), a button opens its share page with the text ready.

### How a mixed post is split

| | One post holds | More than that becomes |
| --- | --- | --- |
| Facebook | Up to 30 pictures, or one video | One post for the pictures and one per video |
| Instagram | 1 item, or a carousel of 2 to 10 pictures and videos | Another carousel |
| YouTube | One video | One upload per video; pictures are left out |
| LinkedIn | Up to 20 pictures, or 1 video, or 1 PDF | More posts, each with the text |
| Threads | Up to 20 pictures and videos | A thread |
| Telegram, Discord | Up to 10 pictures and videos; PDFs apart | More messages |
| Mastodon, Bluesky | 4 pictures, or 1 video | A thread |
| WordPress | Everything, in one article | |
| DEV | Text only | |

PDFs go to LinkedIn, Telegram, Discord and WordPress, and are left out elsewhere.

## Queue

Everything waiting, posted or in trouble, one line per account. **Facebook, YouTube, WordPress and
Mastodon keep the time themselves**: the post is handed over early and goes out with the Mac off.
**The others have no scheduling for apps**, so this Mac posts at their time: it must be on, awake,
online and running Learn Studio.

| If | Then |
| --- | --- |
| The Mac was off at the time and is back within an hour | The post goes out by itself |
| It is back later than that | The post waits, and you choose **Post now**, a new time or removing it |
| A connection drops while a post is being sent | The studio does not send it again, because it may be live. It asks you to look and say |
| Part of a post fails | **Post now** sends only what did not go out |
| You cancel a scheduled Facebook post | It is deleted on Facebook first |
| You cancel a scheduled YouTube video | The uploaded private video is deleted from YouTube |

The hour is a setting, from 5 minutes to a day, under **Accounts → Scheduled posts**, next to
**Keep the Mac from sleeping while a post waits** and **Open Learn Studio when I log in**. The
one-hour default is not Mostafa's own choice yet ([open item](Platform-Plan.md#open-items)).

## All posts

The posts already on each account, whichever app made them, with their likes, comments and views,
a search, and **Use text again** to start a new post from an old one.

What can be edited or deleted differs per platform ([table](#platforms)). LinkedIn, Telegram and
Discord let no app like this read older posts, so there the studio lists what it sent.

- Every delete asks first. A deleted post cannot be brought back, except from WordPress's trash and
  DEV's drafts.
- The studio can change only posts it has just read, never an id typed by the page.
- The list is kept on the Mac for up to 30 days (YouTube's limit for stored data) and removed when
  the account is disconnected. What only the studio remembers has no end date.
- Posts scheduled in another tool do not show until they are out.

### Comments

**Comments** under a post opens what people wrote. Where the platform allows it, answer a comment or
the post itself, and like a comment. An answer is public as soon as you send it. Comments are read
when you open them and are not kept.

## Connecting

Open **Publish → Accounts** and press **Connect**. Each [platform's page](#platforms) has the steps.
There are three kinds:

- **Sign in, nothing else:** Mastodon and WordPress open their own page in the browser, and you allow
  access.
- **Paste one thing** made in the platform's settings: Telegram, Discord, Bluesky, DEV, LinkedIn, Threads.
- **Register the studio once:** Facebook with Instagram, and YouTube. These companies let no app in
  without a registered id. After that, connecting is a normal sign-in. The YouTube client can be
  built into the Mac app ([Configuration](Configuration.md#mac-app-desktop)), and then it is only a sign-in too.

### For people other than the owner

Telegram, Discord, Mastodon, Bluesky, WordPress and DEV work for anyone as they are. The rest work for
the owner's own accounts, and need this before others can use them:

| | Needed |
| --- | --- |
| YouTube | Google's verification of the scope. Until then: a warning screen and at most 100 users ever, who share the project's daily limits |
| Facebook, Instagram, Threads | Meta's Business Verification and App Review, and a small sign-in server, because the app's secret must not be inside an app that others can open |
| LinkedIn | An https sign-in page, so that nobody pastes a token |

## Costs

**Nothing.** No platform here charges for its API, and no server of ours is involved. Checked against each
platform's own documentation in December 2026 (sources on each page).

| Left out | Why |
| --- | --- |
| X's API | Paid for every post and read. The [share page](Social-X.md) is used instead |
| TikTok | Its audit refuses tools made for one's own account, and before the audit posts stay private |
| Pinterest | Needs a review; before it, only the maker sees the pins |
| Hashnode | Its API became a paid feature |
| Reddit | New API access needs an approval |
| Unofficial libraries | They act like a person's browser, against the platforms' rules, and can get an account closed |

## Privacy and safety

- Sign-ins and app secrets are kept in `social-secrets.json`, encrypted with the macOS keychain. The page
  sees only the accounts' names, never a token.
- Files go straight from the Mac to the platform, or for Instagram's pictures and Threads through your own
  linked cloud under a private link that ends within hours. No server of ours is involved.
- Nothing is posted or deleted without a confirmation, except a scheduled post you already confirmed.
- A file that a waiting post needs cannot be deleted from the media folder.
- **Learn Studio** and **Learn Studio Preview** keep separate accounts and queues. Schedule from one of them.

## What a project's video leaves out

It is made by the same renderer as [Video Export](Video-Export.md), so it has the same gaps:
video placed on the stage, animated and video backgrounds, device frames and AI background removal are not
drawn yet. To post those, make the video elsewhere and add the file.

## Code

| File | Role |
| --- | --- |
| `desktop/src/social/service.js` | Ties the parts together; the only door for the page (`desktop:social` in `main.js`) |
| `desktop/src/social/connectors/` | One file per platform: its limits, connecting, posting, old posts, comments. `index.js` lists what a connector holds; a new platform is a new file there |
| `desktop/src/social/auth.js` | Sign-in with Meta and Google, and the browser step the others use |
| `desktop/src/social/meta.js`, `youtube.js` | Posting to Facebook, Instagram and YouTube |
| `desktop/src/social/queue.js` | The queue file (`social-queue.json`), the clock, late and doubtful posts |
| `desktop/src/social/library.js` | Reading, editing and deleting existing posts |
| `desktop/src/social/hosting.js` | Lends files to Instagram and Threads through the linked cloud |
| `desktop/src/social/validate.js` | Checks everything the page sends |
| `frontend/src/lib/social/` | `limits.ts` (the numbers above), `plan.ts` (what each account gets), `outputs.ts` and `prepare.ts` (making the files) |
| `frontend/src/components/social/` | The Publish tab |

**[Live streaming](Live-Streaming.md)** uses the same accounts: `connect("meta", { feature: "live" })` also asks for
`publish_video`, and `accessToken(accountId)` gives a fresh token inside the main process.

## Tested, and not

Three kinds of tests, all on this computer and with no real account ([Testing](Testing.md#social-publishing-end-to-end)):
the plan of each platform, the service against a scripted network, and the whole Mac app from the
first **Connect** to deleting an old post. They check the studio against what the platforms
document. **No real post has been made yet**, so the first one on each platform is still to be tried.

A series of videos, each part with its own caption and hashtags, hands its text to this tab: see [Series](Series.md).
