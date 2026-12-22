# YouTube

Uploads videos to your channel through the official YouTube Data API. **Free** within daily limits
that one creator does not reach.

How a post is written, scheduled and managed is the same for every platform: see
[Social Publishing](Social-Publishing.md). This page holds what is special to YouTube.

## Features

| | |
| --- | --- |
| Text | Title 100 characters; description 5,000 **bytes** (an Arabic letter takes two); tags 500 characters |
| Files | One video per upload; several videos become several uploads. Pictures can be the thumbnail |
| Subtitles | A video made from a project brings its own; for another, add a `.vtt` or `.srt` file. The language is found from the text |
| Playlists | Pick one, or make a new one from the post: a course is a playlist on YouTube |
| Settings | Its own description and time, public, unlisted or private, category, tags, AI content disclosure, made for kids, tell subscribers, thumbnail |
| Scheduling | YouTube keeps the time itself: the video is uploaded at once and stays private until then |
| Old posts | Read with views, likes and comments; edit title, description, tags and visibility; delete |
| Comments | Read and answer. YouTube's API has no like for a comment |
| Per day | 100 uploads, and 10,000 units for the rest (subtitles cost 400, a playlist change or an answer 50, a read 1) |

## Connect

1. In the [Google Cloud console](https://console.cloud.google.com/auth/clients) enable
   **YouTube Data API v3** and create an OAuth client of type **Desktop app**. The Mac app's own
   Google client ([Configuration](Configuration.md#mac-app-desktop)) is used when none is entered;
   then you only press **Connect**.
2. Add the scope `https://www.googleapis.com/auth/youtube.force-ssl` to the consent screen.
3. **Publish the consent screen.** While it is in Testing, the sign-in ends after 7 days.
4. In **Publish → Accounts → YouTube → Set up**, paste the client id and secret, save, press
   **Connect**, and pick the channel.

## Good to know

- If a video is up but its thumbnail, subtitles or playlist failed, the queue says so and never uploads the video again.
- Custom thumbnails need a channel with a verified phone number.
- Cancelling a scheduled video deletes the uploaded private video.

## Sources

Checked in December 2026.

- [Upload a video](https://developers.google.com/youtube/v3/docs/videos/insert)
- [Quota costs](https://developers.google.com/youtube/v3/determine_quota_cost)
- [Captions](https://developers.google.com/youtube/v3/docs/captions/insert)
- [App audience](https://support.google.com/cloud/answer/15549945)
