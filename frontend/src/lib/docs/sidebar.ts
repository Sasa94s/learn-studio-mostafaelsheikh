/**
 * Navigation for the /docs pages, read from docs/_Sidebar.md (the same file the GitHub Wiki
 * uses), so there is one list of pages to keep up to date.
 */
export interface NavItem {
  slug: string;
  label: string;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

const LINK = /\[([^\]]+)\]\(([A-Za-z0-9_.-]+)\.md\)/;

export function parseSidebar(markdown: string): NavSection[] {
  const sections: NavSection[] = [];
  let current: NavSection | null = null;
  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const link = LINK.exec(line);
    if (line.startsWith("**")) {
      if (link) {
        // A bold link on its own line, such as the home page.
        sections.push({ title: "", items: [{ slug: link[2], label: link[1] }] });
        current = null;
      } else {
        current = { title: line.replace(/\*\*/g, "").trim(), items: [] };
        sections.push(current);
      }
    } else if (link && line.startsWith("-")) {
      if (!current) {
        current = { title: "", items: [] };
        sections.push(current);
      }
      current.items.push({ slug: link[2], label: link[1] });
    }
  }
  return sections;
}
