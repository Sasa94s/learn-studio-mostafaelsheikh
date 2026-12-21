"use client";

import { useEffect, useState } from "react";
import { CALLBACK_CHANNEL } from "@/lib/cloud/oauth";

/**
 * Where OneDrive, Google Drive and Dropbox send the user back after sign-in (website only). It
 * hands the answer to the studio tab that opened the popup, on the same origin, and closes. The
 * code or token is never sent anywhere else.
 */
export default function CloudCallbackPage() {
  const [done, setDone] = useState(false);

  useEffect(() => {
    const message = { type: CALLBACK_CHANNEL, href: window.location.href };
    try {
      const channel = new BroadcastChannel(CALLBACK_CHANNEL);
      channel.postMessage(message);
      channel.close();
    } catch {
      // Older browsers: the opener message below still works.
    }
    window.opener?.postMessage(message, window.location.origin);
    // Keep the code out of the history.
    window.history.replaceState(null, "", window.location.pathname);
    setDone(true);
    const t = setTimeout(() => window.close(), 400);
    return () => clearTimeout(t);
  }, []);

  return (
    <main dir="rtl" className="flex min-h-screen items-center justify-center bg-ground p-8 text-center text-ink">
      <div>
        <h1 className="text-lg font-bold">{done ? "تم الربط" : "جارٍ الربط…"}</h1>
        <p className="mt-2 text-sm text-ink-muted">You can close this window and go back to Learn Studio.</p>
      </div>
    </main>
  );
}
