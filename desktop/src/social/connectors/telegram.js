"use strict";

const { PublishError, call, idFrom, jsonBody } = require("../http");
const { isVideo, fileName, typed } = require("./shared");

/**
 * Telegram channels and groups through the official Bot API: free, no review. The person makes a
 * bot with @BotFather and adds it to the channel as an administrator. Bots cannot read a
 * channel's history or schedule, so the studio lists what it sent and keeps the time itself.
 *
 * The API wants the bot's token in the address, so no address is ever put in a message or a log.
 */

const API = "https://api.telegram.org";
const TOKEN = /^\d{5,20}:[A-Za-z0-9_-]{20,100}$/;
const CHAT = /^(@[A-Za-z0-9_]{4,64}|-?\d{5,20})$/;

const ask = async (fetch, token, method, init, options) => {
  const { json } = await call(fetch, "Telegram", `${API}/bot${token}/${method}`, init, options);
  return (json && json.result) || {};
};
const link = (account, id) => (account.handle ? `https://t.me/${account.handle}/${id}` : `https://t.me/c/${account.externalId.replace(/^-100/, "")}/${id}`);

async function connect({ fields, fetch }) {
  const token = typed(fields, "token", "The bot token", TOKEN);
  const raw = typeof (fields && fields.channel) === "string" ? fields.channel.trim().replace(/^(https:\/\/)?t\.me\//, "@") : "";
  const channel = typed({ channel: /^[A-Za-z]/.test(raw) ? `@${raw}` : raw }, "channel", "The channel", CHAT);
  const bot = await ask(fetch, token, "getMe", {});
  const chat = await ask(fetch, token, "getChat", jsonBody({ chat_id: channel }));
  const chatId = idFrom("Telegram", chat.id);
  const me = await ask(fetch, token, "getChatMember", jsonBody({ chat_id: chatId, user_id: bot.id }));
  const mayPost = me.status === "creator" || (me.status === "administrator" && (chat.type !== "channel" || me.can_post_messages)) || (me.status === "member" && chat.type !== "channel");
  if (!mayPost) throw new Error(`Make @${bot.username} an administrator of the channel, with the right to post messages.`);
  return [{ platform: "telegram", externalId: chatId, name: String(chat.title || channel), handle: String(chat.username || ""), tokens: { accessToken: token, refreshToken: null, expiresAt: null } }];
}

const method = (unit, m) => (unit.kind === "document" ? ["sendDocument", "document"] : isVideo(m) ? ["sendVideo", "video"] : m.mime === "image/gif" ? ["sendAnimation", "animation"] : ["sendPhoto", "photo"]);

async function publish(ctx, unit) {
  const token = await ctx.accessToken();
  const silent = unit.silent ? { disable_notification: true } : {};
  const chat_id = ctx.account.externalId;
  let sent;
  if (!unit.media.length) {
    sent = [await ask(ctx.fetch, token, "sendMessage", jsonBody({ chat_id, text: unit.text, ...silent }), { commit: true })];
  } else {
    const body = new FormData();
    body.set("chat_id", chat_id);
    if (unit.silent) body.set("disable_notification", "true");
    if (unit.media.length === 1) {
      const [m] = unit.media;
      const [name, field] = method(unit, m);
      const caption = unit.text || m.caption;
      if (caption) body.set("caption", caption);
      if (name === "sendVideo") body.set("supports_streaming", "true");
      body.set(field, await ctx.file(m), fileName(m));
      sent = [await ask(ctx.fetch, token, name, { method: "POST", body }, { commit: true })];
    } else {
      // One caption shows under the whole album; with one per picture each shows when it is opened.
      const media = unit.media.map((m, i) => {
        const caption = (i ? "" : unit.text) || m.caption;
        return { type: unit.kind === "document" ? "document" : isVideo(m) ? "video" : "photo", media: `attach://f${i}`, ...(caption ? { caption } : {}) };
      });
      body.set("media", JSON.stringify(media));
      for (const [i, m] of unit.media.entries()) body.set(`f${i}`, await ctx.file(m), fileName(m));
      sent = await ask(ctx.fetch, token, "sendMediaGroup", { method: "POST", body }, { commit: true });
    }
  }
  const ids = (Array.isArray(sent) ? sent : []).map((m) => m.message_id).filter(Boolean);
  const id = idFrom("Telegram", ids[0], true);
  return { id, url: link(ctx.account, id), scheduled: false, ref: { ids }, text: unit.text || (unit.media[0] && unit.media[0].caption) || "" };
}

module.exports = {
  rules: { max: 10, kinds: ["text", "photos", "video", "carousel", "document"] },
  textLimit: 4096,
  /** With files the text is a caption, which is shorter. */
  textLimitOf: (unit) => (unit.media.length ? 1024 : 4096),
  remembers: true,
  editable: ["text"],
  connect,
  publish,
  library: {
    async update(ctx, post, patch) {
      const token = await ctx.accessToken();
      const to = { chat_id: ctx.account.externalId, message_id: Number(post.id) };
      if (post.kind === "text") await ask(ctx.fetch, token, "editMessageText", jsonBody({ ...to, text: patch.text }));
      else await ask(ctx.fetch, token, "editMessageCaption", jsonBody({ ...to, caption: patch.text }));
      return { ...post, text: patch.text };
    },
    async remove(ctx, post) {
      const ids = post.ref && Array.isArray(post.ref.ids) && post.ref.ids.length ? post.ref.ids : [Number(post.id)];
      const { json } = await call(ctx.fetch, "Telegram", `${API}/bot${await ctx.accessToken()}/deleteMessages`, jsonBody({ chat_id: ctx.account.externalId, message_ids: ids }));
      if (json && json.result === false) throw new PublishError("Telegram did not delete the message. Give the bot the right to delete messages.");
    },
  },
};
