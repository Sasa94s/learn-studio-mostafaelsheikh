"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useStudioSession } from "@/lib/session/useStudioSession";
import { SignInScreen } from "@/components/auth/SignInScreen";
import { RoleLensMark } from "@/components/brand/RoleLensMark";
import { STUDIO_DOCS_URL, docsAccess } from "@/lib/docs/access";
import { loadDocs, type DocsBundle } from "@/lib/docs/source";
import { pageTitle, renderMarkdown } from "@/lib/docs/markdown";
import { parseSidebar } from "@/lib/docs/sidebar";

const HOME = "README";

/**
 * The documentation wiki inside the studio. Owner only, studio domain only. The pages are
 * loaded after sign-in (from Firestore in production), never bundled into the static site.
 */
export function DocsViewer() {
  const session = useStudioSession();
  const [host, setHost] = useState<string | null>(null);

  useEffect(() => {
    setHost(window.location.hostname);
  }, []);

  const access = host === null ? null : docsAccess(host, session.status === "ready" ? session.user : null);

  useEffect(() => {
    if (access === "redirect") window.location.replace(STUDIO_DOCS_URL);
  }, [access]);

  if (access === null || access === "redirect") return <Centered>Opening the documentation…</Centered>;
  if (access === "sign-in") return <SignInScreen session={session} />;
  if (access === "forbidden") {
    return (
      <Centered>
        <p>The documentation is available to the studio owner only.</p>
        <Link href="/" className="mt-4 inline-block text-accent underline">
          Back to the studio
        </Link>
      </Centered>
    );
  }
  return <DocsReader mode={session.mode} onSignOut={() => void session.signOut()} userName={session.user?.name ?? ""} />;
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ground px-4 text-center text-sm text-ink-body">
      <div className="max-w-sm rounded-xl border border-line bg-surface p-6">{children}</div>
    </div>
  );
}

function DocsReader({ mode, userName, onSignOut }: { mode: Parameters<typeof loadDocs>[0]; userName: string; onSignOut: () => void }) {
  const router = useRouter();
  const params = useSearchParams();
  const slug = params.get("p") || HOME;
  const [bundle, setBundle] = useState<DocsBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [safeHtml, setSafeHtml] = useState("");
  const article = useRef<HTMLElement>(null);

  useEffect(() => {
    loadDocs(mode)
      .then(setBundle)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [mode]);

  const nav = useMemo(() => (bundle?.pages._Sidebar ? parseSidebar(bundle.pages._Sidebar) : []), [bundle]);
  const markdown = bundle?.pages[slug];
  const rendered = useMemo(() => (markdown ? renderMarkdown(markdown, slug) : null), [markdown, slug]);

  // Sanitize before inserting, even though only the owner's published pages get here.
  useEffect(() => {
    if (!rendered) return;
    let live = true;
    import("dompurify").then(({ default: DOMPurify }) => {
      if (live) setSafeHtml(DOMPurify.sanitize(rendered.html, { ADD_ATTR: ["target"] }));
    });
    return () => {
      live = false;
    };
  }, [rendered]);

  useEffect(() => {
    if (rendered) document.title = `${rendered.title} | Learn Studio Docs`;
  }, [rendered]);

  // Draw diagrams and jump to the anchor once the page is in place.
  useEffect(() => {
    const el = article.current;
    if (!el || !safeHtml) return;
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (hash) document.getElementById(hash)?.scrollIntoView();
    else window.scrollTo(0, 0);
    const diagrams = Array.from(el.querySelectorAll<HTMLElement>("pre.mermaid"));
    if (!diagrams.length) return;
    import("mermaid").then(({ default: mermaid }) => {
      const dark = document.documentElement.dataset.theme === "dark";
      mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: dark ? "dark" : "neutral" });
      void mermaid.run({ nodes: diagrams });
    });
  }, [safeHtml]);

  // Links between pages stay inside the app instead of reloading it.
  const onArticleClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    const href = a?.getAttribute("href");
    if (!a || !href || a.target === "_blank" || e.metaKey || e.ctrlKey) return;
    if (href.startsWith("/docs")) {
      e.preventDefault();
      router.push(href);
    }
  };

  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-ground/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/docs" className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-md border border-edge bg-surface">
              <RoleLensMark lens="all" size={26} />
            </span>
            <span className="text-sm font-bold">
              Learn Studio <span className="text-accent">Docs</span>
            </span>
          </Link>
          <div className="flex items-center gap-2 text-xs">
            <Link href="/" className="flex items-center gap-1 rounded-md border border-edge bg-surface px-2.5 py-1.5 text-ink-body hover:border-accent">
              <ArrowLeft className="h-3.5 w-3.5" /> Studio
            </Link>
            <span className="text-ink-muted">{userName}</span>
            <button type="button" onClick={onSignOut} className="rounded px-1.5 py-0.5 text-ink-body hover:bg-raised hover:text-ink">
              Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 lg:grid-cols-[16rem_1fr]">
        <nav aria-label="Documentation" className="text-sm lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
          {nav.map((section, i) => (
            <div key={i} className="mb-4">
              {section.title && <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{section.title}</div>}
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const href = item.slug === HOME ? "/docs" : `/docs?p=${encodeURIComponent(item.slug)}`;
                  const active = item.slug === slug;
                  return (
                    <li key={item.slug}>
                      <Link
                        href={href}
                        aria-current={active ? "page" : undefined}
                        className={`block rounded px-2 py-1 ${active ? "bg-accent text-accent-ink" : "text-ink-body hover:bg-raised hover:text-ink"}`}
                      >
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {bundle && (
            <p className="mt-6 text-[11px] text-ink-muted">
              {bundle.origin === "development"
                ? "Development: read from docs/."
                : `Published ${bundle.publishedAt?.slice(0, 10) ?? ""}${bundle.commit ? ` from ${bundle.commit}` : ""}.`}
            </p>
          )}
        </nav>

        <main className="min-w-0 rounded-xl border border-line bg-surface p-6">
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          {!error && !bundle && <p className="text-sm text-ink-muted">Loading the documentation…</p>}
          {bundle && !markdown && (
            <p className="text-sm text-ink-body">
              There is no page called &ldquo;{slug}&rdquo;.{" "}
              <Link href="/docs" className="text-accent underline">
                Go to the documentation home
              </Link>
              .
            </p>
          )}
          {markdown && (
            <article
              ref={article}
              dir="auto"
              aria-label={pageTitle(markdown, slug)}
              className="docs-prose"
              onClick={onArticleClick}
              dangerouslySetInnerHTML={{ __html: safeHtml }}
            />
          )}
        </main>
      </div>
    </div>
  );
}
