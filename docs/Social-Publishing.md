# Social Publishing

The **Publish** tab is one place for the owner's social media: write a post once, choose what
each platform gets, publish now or at a set time, and look after the posts that are already out.
It works with **Facebook Pages**, **Instagram professional accounts**, **X** and **YouTube**.

Only the owner sees it (`social:publish`, [Authentication and Roles](Authentication-and-Roles.md)).
Connecting and posting happen in the [Mac app](Mac-App.md), which keeps the sign-ins. On the
website the same tab lets you write a post and see how each platform would split it, and
publishing is off.

It has four parts: **New post**, **Queue**, **All posts** and **Accounts**.

## New post

1. Write the **post text**. Any language; each account's box can have its own text instead.
2. Add pictures and videos:
   - **From a project:** pick a saved project, or the one on the canvas. Take any scene or
     moment as a picture, as many as you like, or the project's video. Each project is its own
     file, so add from as many projects as you need. **File → Publish to Social Media…** opens
     the tab with the current project.
   - **From files:** pictures, videos, GIF, SVG, and `.lstudio` project files. A file the
     platforms do not take is converted on this device when the app can read it, and refused with
     the reason when it cannot (for example a PSD).
3. Give each picture a **caption** and a **description for screen readers** if you want. Both are optional.
4. Under **Where it goes**, switch each account on or off, leave out items for it, and open its
   settings: its own text, its own time, and the options below.
5. Read what each account will get. The studio lists the exact posts, what is wrong and what X will
   charge, before anything is sent.
6. Choose **now** or a **date and time**, then **Publish** or **Schedule**, and confirm.

Picking a project's video renders it on this Mac first, at 1080p. You can keep working on
other tabs while it renders. The draft is kept on this device until it is published.

### Settings per platform

| Platform | Settings | Captions per picture |
| --- | --- | --- |
| Facebook | Text, time, which items | On each photo |
| Instagram | Text, time, which items, show a reel in the main grid | No such field: optionally added to the post text |
| X | Text, time, which items, X Premium (longer text and video) | No such field: optionally added to the post text |
| YouTube | Title per video, description, time, public / unlisted / private, category, tags, made for kids, AI content disclosure, notify subscribers, thumbnail | No pictures: a picture can be the thumbnail |

### How a mixed post is split

| | One post holds | More than that becomes |
| --- | --- | --- |
| Facebook | Up to 30 pictures, or one video | One post for the pictures and one per video |
| Instagram | 1 item, or a carousel of 2 to 10 pictures and videos | Another carousel |
| X | 4 pictures, or 1 GIF, or 1 video | A thread |
| YouTube | One video | One upload per video; pictures are left out |

## Queue

Everything waiting, posted or in trouble, one line per account. **Facebook and YouTube keep the time
themselves**: the post is handed over early and goes out with the Mac off. **Instagram and X have no
scheduling for apps**, so this Mac posts them at their time: it must be on, awake, online and
running Learn Studio.

| If | Then |
| --- | --- |
| The Mac was off at the time and is back within an hour | The post goes out by itself |
| It is back later than that | The post waits, and you choose **Post now**, a new time or removing it |
| A connection drops while a post is being sent | The studio does not send it again, because it may be live. It asks you to look and say |
| Part of a post fails | **Try again** posts only what did not go out |
| You cancel a scheduled Facebook post | It is deleted on Facebook first |
| You cancel a scheduled YouTube video | The uploaded private video is deleted from YouTube |

The hour is a setting, from 5 minutes to a day, under **Accounts → Scheduled posts**, next to
**Keep the Mac from sleeping while a post waits** and **Open Learn Studio when I log in**. The
one-hour default is not Mostafa's own choice yet ([open item](Platform-Plan.md#open-items)).

## All posts

The posts already on each account, whichever app made them, with their likes, comments and views,
a search, and **Use text again** to start a new post from an old one.

| | Read | Edit | Delete |
| --- | --- | --- | --- |
| Facebook | Yes; Facebook returns about 600 posts a year | Text, only of posts this app made (Facebook's rule) | Yes |
| Instagram | Yes | No: Instagram has no way for apps to edit a caption | Yes, a carousel as a whole |
| X | Yes, on a button press, because X charges for it | Text, with X Premium, within an hour, posts without files | Yes |
| YouTube | Yes | Title, description, tags, visibility | Yes |

- Every delete asks first. A deleted post cannot be brought back.
- The studio can change only posts it has just read, never an id typed by the page.
- The list is kept on the Mac for up to 30 days (YouTube's limit for stored data) and removed when
  the account is disconnected.
- Posts scheduled in another tool do not show until they are out. Reading and answering comments
  is not built yet.

## Setting up the platforms (owner, once)

Each platform wants its own registered app. Enter the ids in **Publish → Accounts → App settings**,
then press **Connect** and sign in with the browser. Nothing here goes into the repository.

### Facebook and Instagram

1. The Instagram account must be a **professional** account linked to a **Facebook Page** you manage.
   Facebook does not let any app post to a personal profile.
2. At [developers.facebook.com](https://developers.facebook.com/apps/) create an app of type
   Business and add Facebook Login (or Facebook Login for Business, which also gives a
   **configuration id**).
3. Add the redirect address `http://localhost:53682/social/callback`.
4. Permissions: `pages_show_list`, `pages_read_engagement`, `pages_read_user_content`,
   `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_contents`.
   You can use them on your own Pages as the app's admin without a review.
5. **Switch the app to Live.** In Development mode, posts are seen only by people with a role in the app.
6. Paste the App ID and secret.
7. **For pictures on Instagram:** Instagram takes a picture only from a web address. Link a Dropbox or
   an S3-compatible bucket in [Cloud Storage](Cloud-Storage.md) and pick it under **Pictures for
   Instagram**. The picture gets a random name and a private link that ends within hours, and is
   deleted once Instagram has it. Videos go straight to Instagram.

### X

1. At [console.x.com](https://console.x.com/) create a project and an app with **OAuth 2.0**, type
   **Native App**, read and write.
2. Add the redirect address `http://127.0.0.1:53682/social/callback` (X refuses the word `localhost`).
3. Add a card and set a **spending limit**. X has no free tier for new developers ([costs](#costs)).
4. Paste the Client ID.

### YouTube

1. In the [Google Cloud console](https://console.cloud.google.com/auth/clients) enable
   **YouTube Data API v3** and create an OAuth client of type **Desktop app**. The Mac app's own
   Google client ([Configuration](Configuration.md#mac-app-desktop)) is used when none is entered.
2. Add the scope `https://www.googleapis.com/auth/youtube.force-ssl` to the consent screen.
3. **Publish the consent screen.** While it is in Testing, the sign-in ends after 7 days.
4. Paste the client id and secret, connect, and pick the channel.

## Connecting as a user

Connecting is the usual sign-in: press **Connect**, sign in on the platform's own page, allow
access. A user registers nothing, but each platform wants the *studio* registered once by its owner.

| | Press Connect with nothing to enter | Before accounts other than the owner's can use it |
| --- | --- | --- |
| YouTube | Yes, when the Mac app is built with the Google client | Google's verification of the sensitive scope. Until then: a warning screen and at most 100 users ever. All users share the project's daily limits |
| X | Yes, when the Mac app is built with `LEARN_STUDIO_X_CLIENT_ID` | No review step found in X's docs. The app's owner pays X for every user's posts |
| Facebook, Instagram | Not yet: the app's secret must not be inside an app that others can open, so a small sign-in server is needed. Until then the id and secret are entered once in **App settings** | **Business Verification**, and **App Review** of each permission (Advanced Access). Without them it works only for people with a role on the Meta app |

Checked in December 2026: [Meta access levels](https://developers.facebook.com/documentation/development/graph-api/overview/access-levels),
[Meta login security](https://developers.facebook.com/documentation/facebook-login/security),
[Google app audience](https://support.google.com/cloud/answer/15549945).

### Likes

Not built. What the platforms allow an app to do for the signed-in account:

| | Like through the API |
| --- | --- |
| Facebook | Yes, as the Page (`pages_manage_engagement`), free |
| Instagram | Yes, public posts and comments, not stories (`instagram_manage_engagement`), free |
| YouTube | Yes, with the permission the studio already asks for; 50 of the 10,000 daily units each |
| X | **No.** [X removed](https://docs.x.com/changelog) likes, follows and quote posts from every self-serve plan in April 2026; only Enterprise has them |

X also limits replies by apps to people who mentioned or quoted the account (February 2026). A thread
replies to the account's own posts; this is reported to be still allowed, but X's docs do not say
so. Check it with the first real thread.

## Costs

Facebook, Instagram and YouTube are free. X charges its developer account:

| On X | Price |
| --- | --- |
| A post | $0.015 |
| A post with a link | $0.20 |
| Describing a picture | $0.005 |
| Reading one of your own posts | $0.001 |
| Deleting a post | $0.010 |

The studio shows the estimate before publishing and before reading X. Prices are X's own list,
[checked in December 2026](https://docs.x.com/x-api/getting-started/pricing).

## Limits the studio checks

| | Text | Pictures | Video | Per day |
| --- | --- | --- | --- | --- |
| Facebook | 63,206 characters | 10 MB each | One per post | |
| Instagram | 2,200 characters, 30 hashtags | JPEG, between 4:5 and 1.91:1 (made to fit) | 3 seconds to 15 minutes; 60 seconds in a carousel | 100 posts |
| X | 280, or 25,000 with Premium; a link counts as 23 | 5 MB each, GIF 15 MB | 20 minutes, or 125 with Premium | |
| YouTube | Title 100 characters; description 5,000 **bytes** (an Arabic letter takes two); tags 500 | Thumbnail 2 MB | One per upload | 100 uploads; 10,000 units for everything else |

Facebook takes a scheduled time from 10 minutes ahead; the studio hands posts over at most 28 days
ahead and holds later ones itself until then.

## Privacy and safety

- Sign-ins and app secrets are kept in `social-secrets.json`, encrypted with the macOS keychain. The page
  sees only the accounts' names, never a token.
- Files go straight from the Mac to the platform. No server of ours is involved.
- Nothing is posted or deleted without a confirmation, except a scheduled post you already confirmed.
- A file that a waiting post needs cannot be deleted from the media folder.
- **Learn Studio** and **Learn Studio Preview** keep separate accounts and queues. Schedule from one of them.

## What a project's video leaves out

It is made by the same renderer as [Video Export](Video-Export.md), so it has the same gaps:
recorded clips, annotations, imported stage items and scene transitions are not drawn yet. To post those, make
the video elsewhere and add the file.

## Code

| File | Role |
| --- | --- |
| `desktop/src/social/service.js` | Ties the parts together; the only door for the page (`desktop:social` in `main.js`) |
| `desktop/src/social/auth.js` | Sign-in with each platform through the browser and token refresh |
| `desktop/src/social/meta.js`, `x.js`, `youtube.js` | Posting to each platform |
| `desktop/src/social/queue.js` | The queue file (`social-queue.json`), the clock, late and doubtful posts |
| `desktop/src/social/library.js` | Reading, editing and deleting existing posts |
| `desktop/src/social/hosting.js` | Lends Instagram a picture through the linked cloud |
| `desktop/src/social/validate.js` | Checks everything the page sends |
| `frontend/src/lib/social/` | `limits.ts` (the numbers above), `plan.ts` (what each account gets), `outputs.ts` and `prepare.ts` (making the files) |
| `frontend/src/components/social/` | The Publish tab |

**Live streaming** can use the same accounts: `connect("meta", { feature: "live" })` also asks for
`publish_video`, and `accessToken(accountId)` gives a fresh token inside the main process.

## Tested, and not

The desktop tests run the real service against a fake network ([Testing](Testing.md)), and the whole
tab was tried in a browser the same way. **No real post has been made yet**: that needs the
registered apps above.
