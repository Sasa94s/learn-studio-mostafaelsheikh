# X

X's API is paid for every post and every read, with no free tier for new developers, so the studio
does not use it. It uses X's own **share page**, which is official and **free**: the studio prepares
the text, and you press Post on X.

## Features

| | |
| --- | --- |
| Text | The post's text, or its own. Counted X's way out of 280: a link is 23, an emoji 2, an Arabic letter 1 |
| Files | Not through the share page: add them on X |
| Scheduling, old posts, comments, likes | Not possible without the paid API |
| Where it works | In the Mac app and on the website, on any browser signed in to X |

## Use

Nothing to connect. In **New post**, the **X** card shows the text and its length. **Open X with this
text** opens X in your browser. Nothing is sent until you press Post there.

## Why not the API

Checked in December 2026 in [X's price list](https://docs.x.com/x-api/getting-started/pricing): $0.015 a
post, $0.20 with a link, $0.001 for each of your own posts read, $0.010 to delete one.
[Likes and follows](https://docs.x.com/changelog) were removed from every self-serve plan in April
2026. Mostafa decided on 2026-12-22 that connections cost nothing and use official ways only, so
unofficial libraries that act like a browser are out too: they can get an account closed.

## Sources

- [Web Intents](https://docs.x.com/x-for-websites/web-intents/overview)
- [Prices](https://docs.x.com/x-api/getting-started/pricing)
