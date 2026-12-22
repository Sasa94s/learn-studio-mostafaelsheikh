# LinkedIn

Posts to your **personal profile** through LinkedIn's self-serve product Share on LinkedIn. **Free, no
review.**

How a post is written, scheduled and managed is the same for every platform: see
[Social Publishing](Social-Publishing.md). This page holds what is special to LinkedIn.

## Features

| | |
| --- | --- |
| Text | 3,000 characters; hashtags work |
| Files | Up to 20 pictures in one post; each video (MP4, 3 seconds to 30 minutes, 500 MB) and each PDF (100 MB, 300 pages) is its own post with the same text |
| Documents | A PDF shows as pages to swipe, a good fit for lesson slides |
| Settings | Its own text and time, which items, everyone or connections only |
| Scheduling | No scheduling for apps: this Mac posts at the time |
| Old posts | No app like this may read them, so **All posts** lists what was posted from this Mac; their text can be edited, and they can be deleted |
| Comments | Closed to self-serve apps: answer on LinkedIn |

## Connect

LinkedIn sends people back only to an https address, which an app on a Mac does not have, so the
token is made on LinkedIn's own page and pasted once.

1. At [linkedin.com/developers/apps](https://www.linkedin.com/developers/apps) create an app.
   LinkedIn asks for a company Page to attach it to.
2. Under **Products** add **Share on LinkedIn** and **Sign In with LinkedIn using OpenID Connect**.
3. Open the [token generator](https://www.linkedin.com/developers/tools/oauth/token-generator), pick
   the app, tick `openid`, `profile` and `w_member_social`, and copy the token.
4. Paste it in **Publish → Accounts → LinkedIn → Connect**.

## Good to know

- **The token lasts 60 days** and LinkedIn lets no self-serve app renew it. Accounts shows the date, in red for the last week. Make a new token and connect again; waiting posts keep their account.
- Company Pages need LinkedIn's reviewed Community Management product and are not built.

## Sources

Checked in December 2026.

- [Posts API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api)
- [Share on LinkedIn](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin)
- [Token generator](https://www.linkedin.com/developers/tools/oauth/token-generator)
