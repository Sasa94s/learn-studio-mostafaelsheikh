import type { ConnectTarget, SocialPlatform, SocialProvider } from "@/types/social";

/** What the person types to connect a platform that needs no registered app. */
interface ConnectField {
  name: string;
  label: string;
  placeholder: string;
  secret?: boolean;
  optional?: boolean;
}

export interface Connection {
  id: ConnectTarget;
  label: string;
  platforms: SocialPlatform[];
  note: string;
  /** Missing for the sign-ins that use a registered app (AppForm). */
  fields?: ConnectField[];
  /** Where to get what the fields ask for. */
  steps?: string[];
  link?: { href: string; label: string };
  /** Finishes on the platform's own page in the browser. */
  browser?: boolean;
}

export interface AppConnection extends Connection {
  id: SocialProvider;
  console: string;
  idLabel: string;
}

/** docs/Social-<Platform>.md is the page of each. Every one is the platform's official and free way. */
export const APP_CONNECTIONS: AppConnection[] = [
  { id: "meta", label: "Facebook and Instagram", platforms: ["facebook", "instagram"], browser: true, note: "One sign-in brings your Facebook Pages and the Instagram professional accounts linked to them. Personal profiles cannot be posted to by any app.", console: "https://developers.facebook.com/apps/", idLabel: "App ID" },
  { id: "youtube", label: "YouTube", platforms: ["youtube"], browser: true, note: "Signs in with Google and uses the channel you pick.", console: "https://console.cloud.google.com/auth/clients", idLabel: "Client ID (Desktop app)" },
];

export const CONNECTIONS: Connection[] = [
  {
    id: "telegram",
    label: "Telegram",
    platforms: ["telegram"],
    note: "Posts to your channel through a bot of your own.",
    steps: ["In Telegram, send /newbot to @BotFather and copy the token it gives you.", "Add the bot to your channel as an administrator that may post, edit and delete messages."],
    link: { href: "https://t.me/BotFather", label: "Open BotFather" },
    fields: [
      { name: "token", label: "Bot token", placeholder: "123456789:AA…", secret: true },
      { name: "channel", label: "Channel", placeholder: "@mychannel, or its number for a private one" },
    ],
  },
  {
    id: "discord",
    label: "Discord",
    platforms: ["discord"],
    note: "Posts to one channel of your server.",
    steps: ["In the channel's settings open Integrations, then Webhooks, and make a new webhook.", "Press Copy Webhook URL."],
    link: { href: "https://support.discord.com/hc/en-us/articles/228383668", label: "Discord's guide" },
    fields: [{ name: "webhook", label: "Webhook address", placeholder: "https://discord.com/api/webhooks/…", secret: true }],
  },
  {
    id: "mastodon",
    label: "Mastodon",
    platforms: ["mastodon"],
    browser: true,
    note: "Write your server, then allow access in the browser. Nothing to register.",
    fields: [{ name: "server", label: "Your server", placeholder: "mastodon.social" }],
  },
  {
    id: "bluesky",
    label: "Bluesky",
    platforms: ["bluesky"],
    note: "Uses an app password, which can be removed at any time and cannot change your account.",
    steps: ["In Bluesky open Settings, Privacy and security, App passwords, and add one."],
    link: { href: "https://bsky.app/settings/app-passwords", label: "Open app passwords" },
    fields: [
      { name: "handle", label: "Handle", placeholder: "me.bsky.social" },
      { name: "password", label: "App password", placeholder: "xxxx-xxxx-xxxx-xxxx", secret: true },
      { name: "server", label: "Server (only if it is not Bluesky's own)", placeholder: "https://bsky.social", optional: true },
    ],
  },
  {
    id: "wordpress",
    label: "WordPress",
    platforms: ["wordpress"],
    browser: true,
    note: "Write your site's address, then approve Learn Studio on the site itself. The site needs https.",
    fields: [{ name: "site", label: "Site address", placeholder: "https://example.com" }],
  },
  {
    id: "dev",
    label: "DEV",
    platforms: ["dev"],
    note: "Publishes articles on dev.to.",
    steps: ["In DEV open Settings, Extensions, and generate an API key."],
    link: { href: "https://dev.to/settings/extensions", label: "Open DEV settings" },
    fields: [{ name: "key", label: "API key", placeholder: "Your DEV API key", secret: true }],
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    platforms: ["linkedin"],
    note: "Posts to your personal profile. LinkedIn's token lasts 60 days, then you paste a new one.",
    steps: [
      "Make an app at LinkedIn's developer site and add the products Share on LinkedIn and Sign In with LinkedIn using OpenID Connect.",
      "Open the token generator, pick the app, tick openid, profile and w_member_social, and copy the token.",
    ],
    link: { href: "https://www.linkedin.com/developers/tools/oauth/token-generator", label: "Open the token generator" },
    fields: [{ name: "token", label: "Access token", placeholder: "AQ…", secret: true }],
  },
  {
    id: "threads",
    label: "Threads",
    platforms: ["threads"],
    note: "Uses your Meta app. The token renews by itself as long as you post at least once in 60 days.",
    steps: [
      "In your Meta app add the use case Access the Threads API, and add yourself as a Threads tester.",
      "Accept the invitation in Threads under Settings, Website permissions.",
      "In the use case's settings generate a token for your account and copy it.",
    ],
    link: { href: "https://developers.facebook.com/apps/", label: "Open Meta apps" },
    fields: [{ name: "token", label: "Access token", placeholder: "TH…", secret: true }],
  },
];
