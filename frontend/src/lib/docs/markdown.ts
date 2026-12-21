import { Marked, type Tokens } from "marked";

/**
 * Renders a wiki page (GitHub-flavored Markdown) for the /docs pages. Links between pages
 * (`Page.md#anchor`) become studio links (`/docs?p=Page#anchor`); headings get GitHub-style
 * ids so those anchors work; ```mermaid blocks are left for the viewer to draw.
 * The HTML must still be sanitized before it is inserted (see DocsViewer).
 */

export interface DocHeading {
  depth: number;
  text: string;
  id: string;
}

export interface RenderedDoc {
  html: string;
  title: string;
  headings: DocHeading[];
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** GitHub-style heading id: lower case, punctuation removed, spaces to hyphens. */
export function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/<[^>]*>/g, "")
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

const PAGE_LINK = /^([A-Za-z0-9_.-]+)\.md(#[^\s]*)?$/;

/** Where a link in a wiki page should point inside the studio, or null for a plain URL. */
export function docHref(href: string): { href: string; external: boolean } {
  if (/^(https?:|mailto:)/i.test(href)) return { href, external: true };
  if (href.startsWith("#")) return { href, external: false };
  const m = PAGE_LINK.exec(href);
  if (m) {
    const slug = m[1] === "README" ? "" : `?p=${encodeURIComponent(m[1])}`;
    return { href: `/docs${slug}${m[2] ?? ""}`, external: false };
  }
  // Other repository paths (for example production-kit/...) are not served by the app.
  return { href: "", external: false };
}

/** The page's first level-1 heading, or the slug. */
export function pageTitle(markdown: string, slug: string): string {
  const m = /^#\s+(.+)$/m.exec(markdown);
  return m ? m[1].trim() : slug.replace(/-/g, " ");
}

export function renderMarkdown(markdown: string, slug = ""): RenderedDoc {
  const headings: DocHeading[] = [];
  const used = new Map<string, number>();
  const marked = new Marked({ gfm: true, async: false });
  marked.use({
    renderer: {
      heading(this: { parser: { parseInline(t: Tokens.Generic[]): string } }, token: Tokens.Heading) {
        const inner = this.parser.parseInline(token.tokens);
        const plain = token.text.replace(/[`*_]/g, "");
        const base = slugify(plain) || "section";
        const n = used.get(base) ?? 0;
        used.set(base, n + 1);
        const id = n ? `${base}-${n}` : base;
        headings.push({ depth: token.depth, text: plain, id });
        return `<h${token.depth} id="${id}">${inner}</h${token.depth}>\n`;
      },
      link(this: { parser: { parseInline(t: Tokens.Generic[]): string } }, token: Tokens.Link) {
        const inner = this.parser.parseInline(token.tokens);
        const target = docHref(token.href);
        if (!target.href) return `<span>${inner}</span>`;
        const title = token.title ? ` title="${escapeHtml(token.title)}"` : "";
        const ext = target.external ? ' target="_blank" rel="noopener noreferrer"' : "";
        return `<a href="${escapeHtml(target.href)}"${title}${ext}>${inner}</a>`;
      },
      code(token: Tokens.Code) {
        if (token.lang === "mermaid") return `<pre class="mermaid">${escapeHtml(token.text)}</pre>\n`;
        const lang = token.lang ? ` class="language-${escapeHtml(token.lang)}"` : "";
        return `<pre><code${lang}>${escapeHtml(token.text)}</code></pre>\n`;
      },
    },
  });
  const html = marked.parse(markdown) as string;
  return { html, title: pageTitle(markdown, slug), headings };
}
