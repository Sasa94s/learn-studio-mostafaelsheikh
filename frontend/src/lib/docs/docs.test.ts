import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DEMO_USERS } from "@/lib/auth";
import { docsAccess } from "./access";
import { docHref, renderMarkdown, slugify } from "./markdown";
import { parseSidebar } from "./sidebar";

const DOCS = join(__dirname, "..", "..", "..", "..", "docs");

describe("docs access", () => {
  it("is owner-only on the studio domain and never on the learner domain", () => {
    expect(docsAccess("learn.mostafaelsheikh.com", DEMO_USERS.owner)).toBe("redirect");
    expect(docsAccess("studio.learn.mostafaelsheikh.com", null)).toBe("sign-in");
    expect(docsAccess("studio.learn.mostafaelsheikh.com", DEMO_USERS.owner)).toBe("ok");
    for (const role of ["reviewer", "author", "ai_pipeline", "learner"] as const) {
      expect(docsAccess("studio.learn.mostafaelsheikh.com", DEMO_USERS[role])).toBe("forbidden");
    }
  });
});

describe("docs markdown", () => {
  it("turns page links into studio links and keeps anchors", () => {
    expect(docHref("Getting-Started.md").href).toBe("/docs?p=Getting-Started");
    expect(docHref("Content-Governance.md#firestore-option-a").href).toBe("/docs?p=Content-Governance#firestore-option-a");
    expect(docHref("README.md").href).toBe("/docs");
    expect(docHref("https://example.com").external).toBe(true);
    expect(docHref("production-kit/HANDOFF.md").href).toBe("");
  });

  it("gives headings GitHub-style ids and escapes code", () => {
    const { html, headings } = renderMarkdown("# Title\n\n## Firestore (Option A)\n\n```js\n<b>x</b>\n```\n");
    expect(headings.map((h) => h.id)).toEqual(["title", "firestore-option-a"]);
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(slugify("The 12 core tokens")).toBe("the-12-core-tokens");
  });
});

describe("the wiki in docs/", () => {
  const files = readdirSync(DOCS).filter((f) => f.endsWith(".md"));
  const slugs = new Set(files.map((f) => f.slice(0, -3)));
  const pages = Object.fromEntries(files.map((f) => [f.slice(0, -3), readFileSync(join(DOCS, f), "utf8")]));

  it("lists every page in the sidebar, and the sidebar only links to pages that exist", () => {
    const nav = parseSidebar(pages["_Sidebar"]).flatMap((s) => s.items.map((i) => i.slug));
    for (const slug of nav) expect(slugs.has(slug), `${slug} in _Sidebar.md`).toBe(true);
    const listed = new Set(nav);
    for (const slug of slugs) {
      if (slug.startsWith("_")) continue;
      expect(listed.has(slug), `${slug}.md is not in _Sidebar.md`).toBe(true);
    }
  });

  it("has no broken links between pages or to their headings", () => {
    const ids = Object.fromEntries(Object.entries(pages).map(([s, md]) => [s, new Set(renderMarkdown(md, s).headings.map((h) => h.id))]));
    for (const [slug, md] of Object.entries(pages)) {
      for (const m of md.matchAll(/\]\(([A-Za-z0-9_.-]+)\.md(?:#([^)\s]+))?\)/g)) {
        expect(slugs.has(m[1]), `${slug}.md links to missing ${m[1]}.md`).toBe(true);
        if (m[2]) expect(ids[m[1]].has(m[2]), `${slug}.md links to missing #${m[2]} in ${m[1]}.md`).toBe(true);
      }
    }
  });
});
