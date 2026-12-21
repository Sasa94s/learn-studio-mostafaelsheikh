import type { Metadata } from "next";
// The brand's three typefaces ship inside the app, so the studio works fully offline.
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/600.css";
import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mostafa ElSheikh | Learn Studio",
  description:
    "Course Content Generator & 5-Domain AI Video Blueprint Studio for learn.mostafaelsheikh.com",
  // Points at the untouched brand-kit original; no copy or variant is made.
  icons: { icon: "/brand-kit/original/logos/complete-experience.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">{children}</body>
    </html>
  );
}
