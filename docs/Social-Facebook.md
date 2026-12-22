# Facebook

Posts to the **Pages** you manage, through Meta's official Graph API. **Free.**

How a post is written, scheduled and managed is the same for every platform: see
[Social Publishing](Social-Publishing.md). This page holds what is special to Facebook.

## Features

| | |
| --- | --- |
| Text | 63,206 characters; a link in a post without files gets a preview |
| Files | Up to 30 pictures in one post, each with its own caption and description, or one video. A video is its own post |
| Settings | Its own text, its own time, which items |
| Scheduling | Facebook keeps the time itself, from 15 minutes to 28 days ahead; the studio holds nearer and later ones itself |
| Old posts | Read (Facebook returns about 600 a year) with reactions, comments and shares; edit the text of posts this app made; delete |
| Comments | Read, answer and like, as the Page |
| Not possible | Personal profiles and groups: Facebook lets no app post there |

## Connect

One sign-in covers Facebook and [Instagram](Social-Instagram.md).

1. At [developers.facebook.com](https://developers.facebook.com/apps/) create an app of type
   Business and add Facebook Login (or Facebook Login for Business, which also gives a
   **configuration id**).
2. Add the redirect address `http://localhost:53682/social/callback`.
3. Permissions: `pages_show_list`, `pages_read_engagement`, `pages_read_user_content`,
   `pages_manage_posts`, `pages_manage_engagement`, `instagram_basic`, `instagram_content_publish`,
   `instagram_manage_contents`, `instagram_manage_comments`. As the app's admin you can use them
   on your own Pages without a review.
4. **Switch the app to Live.** In Development mode, posts are seen only by people with a role in the app.
5. In **Publish → Accounts → Facebook and Instagram → Set up**, paste the App ID and secret, save,
   press **Connect**, and pick your Pages in the browser.

## Good to know

- A Page's sign-in has no end date. Facebook ends it if you change your password or remove the app.
- Cancelling a scheduled post deletes it on Facebook first.

## Sources

Checked in December 2026.

- [Page posts](https://developers.facebook.com/docs/pages-api/posts)
- [Access levels](https://developers.facebook.com/documentation/development/graph-api/overview/access-levels)
- [Login security](https://developers.facebook.com/documentation/facebook-login/security)
