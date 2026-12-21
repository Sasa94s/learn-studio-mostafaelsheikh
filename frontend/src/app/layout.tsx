import type { Metadata } from "next";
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
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
