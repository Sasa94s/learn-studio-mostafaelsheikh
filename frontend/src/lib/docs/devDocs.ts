/// <reference types="webpack-env" />

/**
 * Development only: reads docs/*.md straight from the repository so `next dev` shows the
 * docs without publishing them. source.ts imports this module only when
 * NODE_ENV is "development", so production builds never include the pages.
 * next.config.ts loads .md files as text in development.
 */
export function devDocsPages(): Record<string, string> {
  const ctx = require.context("../../../../docs", false, /\.md$/);
  const pages: Record<string, string> = {};
  for (const key of ctx.keys()) {
    const slug = key.replace(/^\.\//, "").replace(/\.md$/, "");
    const mod = ctx(key) as string | { default: string };
    pages[slug] = typeof mod === "string" ? mod : mod.default;
  }
  return pages;
}
