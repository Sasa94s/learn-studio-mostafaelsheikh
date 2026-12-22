# Telegram

Posts to your **channel** or group through the official Bot API, with a bot of your own. **Free, no
review.**

How a post is written, scheduled and managed is the same for every platform: see
[Social Publishing](Social-Publishing.md). This page holds what is special to Telegram.

## Features

| | |
| --- | --- |
| Text | 4,096 characters; 1,024 under a file. A longer text goes first as its own message |
| Files | Albums of up to 10 pictures and videos together; a GIF alone; PDFs in their own message. 50 MB a file, 10 MB a picture |
| Captions | On each picture of an album |
| Settings | Its own text and time, which items, arrive without a sound |
| Scheduling | No scheduling for apps: this Mac posts at the time |
| Old posts | No app like this may read them, so **All posts** lists what was posted from this Mac; their text can be edited, and they can be deleted |
| Comments | A bot cannot read a channel's comments: answer in Telegram |

## Connect

1. In Telegram, send `/newbot` to [@BotFather](https://t.me/BotFather) and copy the token.
2. Add the bot to the channel as an **administrator** that may post, edit and delete messages.
3. In **Publish → Accounts → Telegram → Connect**, paste the token and the channel (`@name`, its
   `t.me` link, or its number for a private channel).

## Good to know

- The token works until you revoke it in BotFather.
- A bot's token is part of Telegram's web addresses, so the studio never shows or logs an address.

## Sources

Checked in December 2026.

- [Bot API](https://core.telegram.org/bots/api)
