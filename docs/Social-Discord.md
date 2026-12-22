# Discord

Posts to one channel of your server through a **webhook**, Discord's official way without a bot.
**Free, no review.**

How a post is written, scheduled and managed is the same for every platform: see
[Social Publishing](Social-Publishing.md). This page holds what is special to Discord.

## Features

| | |
| --- | --- |
| Text | 2,000 characters, with Discord's Markdown |
| Files | Up to 10 pictures and videos in a message; PDFs in their own. 10 MB a file, more on a server with boosts |
| Settings | Its own text and time, which items, arrive without a sound |
| Scheduling | No scheduling for apps: this Mac posts at the time |
| Old posts | No app like this may read them, so **All posts** lists what was posted from this Mac; their text can be edited, and they can be deleted |
| Comments | A webhook cannot read the channel: answer in Discord |

## Connect

1. In the channel's settings open **Integrations → Webhooks**, make a webhook, and press **Copy
   Webhook URL**.
2. Paste it in **Publish → Accounts → Discord → Connect**. For another channel, connect again with
   its own webhook.

## Good to know

- `@everyone` and other mentions in a post never ping anyone.
- Anyone with the webhook's address can post to that channel. The studio keeps it in the keychain; delete the webhook in Discord to end it.

## Sources

Checked in December 2026.

- [Webhooks](https://docs.discord.com/developers/resources/webhook)
- [Making a webhook](https://support.discord.com/hc/en-us/articles/228383668)
