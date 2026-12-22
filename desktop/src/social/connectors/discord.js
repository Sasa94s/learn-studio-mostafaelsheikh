"use strict";

const { call, idFrom, jsonBody } = require("../http");
const { fileName, typed } = require("./shared");

/**
 * A Discord channel through its own webhook: free, official, no bot and no review. A webhook can
 * edit and delete what it sent, and cannot read the channel or schedule.
 */

const WEBHOOK = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/(\d{5,25})\/([A-Za-z0-9_-]{20,200})\/?$/;
const at = (id, token) => `https://discord.com/api/v10/webhooks/${id}/${token}`;

async function connect({ fields, fetch }) {
  const [, id, token] = WEBHOOK.exec(typed(fields, "webhook", "The webhook address", WEBHOOK));
  const hook = (await call(fetch, "Discord", at(id, token))).json || {};
  return [{ platform: "discord", externalId: idFrom("Discord", hook.id), name: String(hook.name || "Discord"), handle: `${hook.guild_id || "@me"}/${hook.channel_id || ""}`, tokens: { accessToken: token, refreshToken: null, expiresAt: null } }];
}

const address = async (ctx) => at(ctx.account.externalId, await ctx.accessToken());

async function publish(ctx, unit) {
  const payload = {
    content: unit.text,
    // A post must never ping a whole server because its text holds @everyone.
    allowed_mentions: { parse: [] },
    // Discord's flag for a message without a notification.
    ...(unit.silent ? { flags: 4096 } : {}),
    ...(unit.media.length ? { attachments: unit.media.map((m, i) => ({ id: i, filename: fileName(m), ...(m.alt ? { description: m.alt } : {}) })) } : {}),
  };
  let init = jsonBody(payload);
  if (unit.media.length) {
    const body = new FormData();
    body.set("payload_json", JSON.stringify(payload));
    for (const [i, m] of unit.media.entries()) body.set(`files[${i}]`, await ctx.file(m), fileName(m));
    init = { method: "POST", body };
  }
  const { json } = await call(ctx.fetch, "Discord", `${await address(ctx)}?wait=true`, init, { commit: true });
  const id = idFrom("Discord", json && json.id, true);
  return { id, url: `https://discord.com/channels/${ctx.account.handle}/${id}`, scheduled: false };
}

module.exports = {
  rules: { max: 10, kinds: ["text", "photos", "video", "carousel", "document"] },
  textLimit: 2000,
  remembers: true,
  editable: ["text"],
  connect,
  publish,
  library: {
    async update(ctx, post, patch) {
      await call(ctx.fetch, "Discord", `${await address(ctx)}/messages/${encodeURIComponent(post.id)}`, jsonBody({ content: patch.text, allowed_mentions: { parse: [] } }, {}, "PATCH"));
      return { ...post, text: patch.text };
    },
    async remove(ctx, post) {
      await call(ctx.fetch, "Discord", `${await address(ctx)}/messages/${encodeURIComponent(post.id)}`, { method: "DELETE" });
    },
  },
};
