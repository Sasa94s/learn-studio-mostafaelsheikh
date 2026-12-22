# WordPress

Publishes **articles** to a WordPress site you run, through WordPress's own REST API. **Free, no plugin.**

How a post is written, scheduled and managed is the same for every platform: see
[Social Publishing](Social-Publishing.md). This page holds what is special to WordPress.

## Features

| | |
| --- | --- |
| Text | The first line is the title, or write another. Paragraphs and links become WordPress blocks |
| Files | Pictures and videos with captions inside the article, PDFs as links, and the first picture as the featured image if you want |
| Settings | Its own text and time, which items, title, tags (new ones are made), featured image, send as a draft |
| Scheduling | The site keeps the time itself |
| Old posts | Read, with drafts and scheduled ones; edit the title; delete moves to the site's trash. The body is edited in WordPress, so its layout is never lost |
| Comments | Read and answer |

## Connect

The site needs https and WordPress 5.6 or newer. In **Publish → Accounts → WordPress → Connect**,
write its address, press **Continue in the browser**, and approve **Learn Studio** on the site. It
makes an application password for this app alone, which you can revoke in your profile there.

## Good to know

- Some security plugins switch off application passwords or the REST API. The studio says which one is missing.
- The site's own upload limit applies to large videos.

## Sources

Checked in December 2026.

- [Posts](https://developer.wordpress.org/rest-api/reference/posts/)
- [Application passwords](https://make.wordpress.org/core/2020/11/05/application-passwords-integration-guide/)
