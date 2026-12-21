import { Suspense } from "react";
import type { Metadata } from "next";
import { DocsViewer } from "@/components/docs/DocsViewer";

export const metadata: Metadata = {
  title: "Learn Studio Docs",
  robots: { index: false, follow: false },
};

/** The documentation wiki. The page is an empty shell; content loads after owner sign-in. */
export default function DocsPage() {
  return (
    <Suspense fallback={null}>
      <DocsViewer />
    </Suspense>
  );
}
