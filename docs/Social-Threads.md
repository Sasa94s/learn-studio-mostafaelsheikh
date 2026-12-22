# Threads

Posts to your Threads account through Meta's official Threads API. **Free, and no review for the
app's own testers**, which is all a personal studio needs.

How a post is written, scheduled and managed is the same for every platform: see
[Social Publishing](Social-Publishing.md). This page holds what is special to Threads.

## Features

| | |
| --- | --- |
| Text | 500 characters, up to 5 links, and one topic |
| Files | A carousel of up to 20 pictures and videos; more becomes a thread. A GIF is sent as a still |
| Video | Up to 5 minutes and 1 GB |
| Settings | Its own text and time, which items, topic |
| Scheduling | No scheduling for apps: this Mac posts at the time |
| Old posts | Read and delete. No app can edit a post |
| Comments | Read and answer |
| Per day | 250 posts, 1,000 answers, 100 deletions |

## Connect

1. In your [Meta app](https://developers.facebook.com/apps/) (the one from
   [Facebook](Social-Facebook.md#connect) works) add the use case **Access the Threads API** with
   `threads_basic`, `threads_content_publish`, `threads_read_replies`, `threads_manage_replies`
   and `threads_delete`.
2. Add your account as a **Threads tester**, and accept in Threads under **Settings → Website permissions**.
3. In the use case's settings generate a token for your account.
4. Paste it in **Publish → Accounts → Threads → Connect**.
5. **For any picture or video:** Threads takes files only from a web address. Pick a linked cloud
   under **Accounts → Files for Instagram and Threads**, as for [Instagram](Social-Instagram.md#connect).

## Good to know

- The token lasts 60 days and the app renews it when it is used after half of that. Post at least once a month, or connect again.
- Not confirmed yet: Meta's written guide describes a longer way with an https return address, and does not mention the token button of step 3.

## Sources

Checked in December 2026.

- [Threads API](https://developers.facebook.com/docs/threads)
- [Posts](https://developers.facebook.com/docs/threads/posts)
- [Long-lived tokens](https://developers.facebook.com/docs/threads/get-started/long-lived-tokens)
