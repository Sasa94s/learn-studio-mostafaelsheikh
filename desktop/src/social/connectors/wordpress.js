"use strict";

const crypto = require("node:crypto");
const { call, idFrom, jsonBody } = require("../http");
const { count, fileName, https, plain, str, typed, webAddress } = require("./shared");

/**
 * A WordPress site the person runs, through WordPress's own REST API. Connecting opens the site's
 * "Authorize Application" page; the site makes an application password for this app alone, which
 * can be revoked in the person's profile. WordPress holds scheduled posts itself.
 */

/** Joins the API's root with a route. A site without pretty links has ?rest_route= in its root. */
function api(root, route, fields = {}) {
  const url = new URL(root);
  if (url.searchParams.has("rest_route")) url.searchParams.set("rest_route", `/${route}`);
  else url.pathname = `${url.pathname.replace(/\/$/, "")}/${route}`;
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, v);
  return url.toString();
}

/** Finds the site's API. A site often answers from another address (www), so one step is followed. */
async function discover(fetch, site) {
  let last;
  for (const root of [`${site}/wp-json/`, `${site}/?rest_route=/`]) {
    let url = root;
    try {
      for (let i = 0; i < 3; i++) {
        const { status, headers, json } = await call(fetch, "WordPress", url, {}, { accept: [301, 302, 307, 308] });
        if (status < 300) {
          if (json && json.namespaces && json.namespaces.includes("wp/v2")) return { root: url, about: json };
          break;
        }
        url = webAddress(new URL(headers.get("location") || "", url).toString(), "The site").toString();
      }
    } catch (err) {
      last = err;
    }
  }
  throw new Error(`No WordPress API was found at ${site}. It may be switched off by a plugin.${last ? ` (${last.message})` : ""}`);
}

async function connect({ fields, fetch, browser }) {
  const url = webAddress(typed(fields, "site", "The site's address"), "The site's address");
  const site = `${url.origin}${url.pathname.replace(/\/(wp-admin.*)?$/, "")}`;
  const { root, about } = await discover(fetch, site);
  const page = about.authentication && about.authentication["application-passwords"];
  const authorize = page && page.endpoints && page.endpoints.authorization;
  if (!authorize) throw new Error("This site has application passwords switched off. They need https and WordPress 5.6 or newer.");
  if (webAddress(authorize, "The site's sign-in page").host !== new URL(root).host) throw new Error("The site's sign-in page is on another address, so it was not opened.");
  return browser({
    what: "WordPress sign-in",
    param: "password",
    open: (redirect, state) => {
      const at = new URL(authorize);
      at.searchParams.set("app_name", "Learn Studio");
      at.searchParams.set("app_id", crypto.randomUUID());
      at.searchParams.set("success_url", `${redirect}?state=${state}`);
      at.searchParams.set("reject_url", `${redirect}?state=${state}&error=The+connection+was+refused.`);
      return at.toString();
    },
    async onCode(password, params) {
      const user = str(params.get("user_login"));
      const accessToken = Buffer.from(`${user}:${password}`).toString("base64");
      const me = (await call(fetch, "WordPress", api(root, "wp/v2/users/me", { context: "edit" }), { headers: { authorization: `Basic ${accessToken}` } })).json || {};
      if (me.capabilities && !me.capabilities.publish_posts) throw new Error("This user may not publish on the site.");
      return [{ platform: "wordpress", externalId: `${root}#${idFrom("WordPress", me.id)}`, name: plain(about.name) || url.host, handle: site, tokens: { accessToken, refreshToken: null, expiresAt: null, root } }];
    },
  });
}

const auth = async (ctx) => ({ authorization: `Basic ${await ctx.accessToken()}` });
const at = (ctx, route, fields) => api(ctx.account.tokens.root, route, fields);

const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const linked = (s) => escape(s).replace(/https?:\/\/[^\s<>"]+/g, (u) => {
  const end = /[.,;:!?)\]}»،؛؟]*$/.exec(u)[0];
  const link = u.slice(0, u.length - end.length);
  return `<a href="${link}">${link}</a>${end}`;
});

/** The post's body as WordPress blocks, so that it stays easy to change in its editor. */
function blocks(text, files) {
  const out = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<!-- wp:paragraph -->\n<p>${linked(p).replace(/\n/g, "<br>")}</p>\n<!-- /wp:paragraph -->`);
  for (const f of files) {
    const caption = f.caption ? `<figcaption class="wp-element-caption">${escape(f.caption)}</figcaption>` : "";
    if (f.mime.startsWith("video/")) out.push(`<!-- wp:video {"id":${f.id}} -->\n<figure class="wp-block-video"><video controls src="${escape(f.url)}"></video>${caption}</figure>\n<!-- /wp:video -->`);
    else if (f.mime.startsWith("image/")) out.push(`<!-- wp:image {"id":${f.id},"sizeSlug":"full","linkDestination":"none"} -->\n<figure class="wp-block-image size-full"><img src="${escape(f.url)}" alt="${escape(f.alt)}" class="wp-image-${f.id}"/>${caption}</figure>\n<!-- /wp:image -->`);
    else out.push(`<!-- wp:paragraph -->\n<p><a href="${escape(f.url)}">${escape(f.name)}</a></p>\n<!-- /wp:paragraph -->`);
  }
  return out.join("\n\n");
}

async function upload(ctx, m) {
  const name = `${m.file.slice(0, 16)}.${m.file.split(".").pop()}`;
  const headers = { ...(await auth(ctx)), "content-type": m.mime, "content-disposition": `attachment; filename="${name}"` };
  const json = (await call(ctx.fetch, "WordPress upload", at(ctx, "wp/v2/media"), { method: "POST", headers, body: await ctx.file(m) })).json || {};
  const id = Number(idFrom("WordPress upload", json.id));
  if (m.alt) await call(ctx.fetch, "WordPress upload", at(ctx, `wp/v2/media/${id}`), jsonBody({ alt_text: m.alt }, await auth(ctx)));
  return { id, url: https(json.source_url) || "", mime: m.mime, caption: m.caption || "", alt: m.alt || "", name: fileName(m) };
}

/** WordPress wants the tags' numbers. A tag that is not there yet is made. */
async function tagIds(ctx, names) {
  const ids = [];
  for (const name of names) {
    const found = (await call(ctx.fetch, "WordPress tags", at(ctx, "wp/v2/tags", { search: name, per_page: 100 }), { headers: await auth(ctx) })).json || [];
    const same = found.find((t) => plain(t.name).toLowerCase() === name.toLowerCase());
    const tag = same || (await call(ctx.fetch, "WordPress tags", at(ctx, "wp/v2/tags"), jsonBody({ name }, await auth(ctx)))).json || {};
    ids.push(Number(idFrom("WordPress tags", tag.id)));
  }
  return ids;
}

async function publish(ctx, unit) {
  const a = unit.article;
  const files = [];
  for (const m of unit.media) {
    files.push(await upload(ctx, m));
    ctx.progress(files.length / (unit.media.length + 1));
  }
  const cover = a.cover ? files.find((f) => f.mime.startsWith("image/")) : null;
  const tags = await tagIds(ctx, a.tags);
  const later = a.draft ? null : await ctx.publishTime();
  const body = {
    title: unit.title,
    content: blocks(unit.text, files.filter((f) => f !== cover)),
    status: a.draft ? "draft" : later ? "future" : "publish",
    ...(later ? { date_gmt: new Date(later).toISOString().slice(0, 19) } : {}),
    ...(tags.length ? { tags } : {}),
    ...(cover ? { featured_media: cover.id } : {}),
  };
  const json = (await call(ctx.fetch, "WordPress post", at(ctx, "wp/v2/posts"), jsonBody(body, await auth(ctx)), { commit: true })).json || {};
  const id = idFrom("WordPress post", json.id, true);
  return { id, url: https(json.link) || ctx.account.handle, scheduled: !!later };
}

const STATUS = { publish: "public", future: "public", private: "private", draft: "draft", pending: "draft" };

function livePost(p) {
  const media = ((p._embedded && p._embedded["wp:featuredmedia"]) || [])[0] || {};
  const status = STATUS[p.status] || p.status;
  return {
    id: String(p.id),
    kind: media.source_url ? "photo" : "text",
    title: plain(p.title && (p.title.raw || p.title.rendered)),
    text: plain(p.excerpt && p.excerpt.rendered),
    createdAt: p.date_gmt ? `${p.date_gmt}Z` : `${p.date}Z`,
    url: https(p.link) || "",
    image: https(media.source_url),
    privacy: status,
    publishAt: p.status === "future" ? `${p.date_gmt}Z` : null,
    stats: { views: null, likes: null, comments: null, shares: null },
    // The body is blocks and HTML: changing it as plain text would lose them, so that stays in WordPress.
    can: { edit: ["title"], remove: true },
  };
}

module.exports = {
  rules: { max: 60, kinds: ["article"] },
  textLimit: 200_000,
  hold: { near: 60_000, min: 0 },
  connect,
  publish,
  async cancel(ctx, result) {
    await call(ctx.fetch, "WordPress", at(ctx, `wp/v2/posts/${encodeURIComponent(result.id)}`), { method: "DELETE", headers: await auth(ctx) });
  },
  library: {
    async list(ctx, cursor) {
      const page = Number(cursor) || 1;
      const url = at(ctx, "wp/v2/posts", { per_page: 25, page, context: "edit", status: "publish,future,draft,private", author: ctx.account.externalId.split("#").pop(), _embed: "wp:featuredmedia" });
      const { headers, json } = await call(ctx.fetch, "WordPress posts", url, { headers: await auth(ctx) });
      return { posts: (json || []).map(livePost), next: Number(headers.get("x-wp-totalpages")) > page ? String(page + 1) : null };
    },
    async update(ctx, post, patch) {
      await call(ctx.fetch, "WordPress", at(ctx, `wp/v2/posts/${encodeURIComponent(post.id)}`), jsonBody({ title: patch.title }, await auth(ctx)));
      return { ...post, title: patch.title };
    },
    /** To the site's trash, where it can be brought back. */
    async remove(ctx, post) {
      await call(ctx.fetch, "WordPress", at(ctx, `wp/v2/posts/${encodeURIComponent(post.id)}`), { method: "DELETE", headers: await auth(ctx) });
    },
  },
  async comments(ctx, post) {
    const json = (await call(ctx.fetch, "WordPress comments", at(ctx, "wp/v2/comments", { post: post.id, per_page: 100, order: "asc" }), { headers: await auth(ctx) })).json || [];
    const me = ctx.account.externalId.split("#").pop();
    return json.map((c) => ({ id: String(c.id), author: plain(c.author_name) || "Guest", text: plain(c.content && c.content.rendered), createdAt: `${c.date_gmt}Z`, likes: count(undefined), mine: String(c.author) === me, nested: !!c.parent }));
  },
  async reply(ctx, post, comment, text) {
    await call(ctx.fetch, "WordPress comment", at(ctx, "wp/v2/comments"), jsonBody({ post: Number(post.id), content: text, ...(comment ? { parent: Number(comment.id) } : {}) }, await auth(ctx)), { commit: true });
  },
  blocks,
};
