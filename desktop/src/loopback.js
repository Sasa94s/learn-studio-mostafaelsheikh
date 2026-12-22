"use strict";

const http = require("node:http");

/**
 * Waits for one browser sign-in to come back to this Mac. The app opens the provider's page in
 * the system browser and listens on 127.0.0.1 until the provider redirects there; nothing outside
 * this Mac can reach the listener. Used by cloud storage and social sign-in, which share one port.
 */

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

const PAGE = (title, text) => `<!doctype html><meta charset="utf-8"><title>Learn Studio</title>
<body style="font-family:-apple-system,system-ui,sans-serif;padding:3rem;text-align:center">
<h1>${title}</h1><p>${text}</p></body>`;

/**
 * `what` names the sign-in in messages. `open` opens the provider's page once the listener is up.
 * `onCode` trades the code for whatever the caller wants back; its result resolves the promise.
 * `param` names what the provider sends back in place of a code.
 */
function waitForCode({ what, path, port, state, open, onCode, param = "code", timeoutMs = DEFAULT_TIMEOUT_MS }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let answered = false;
    const html = { "content-type": "text/html; charset=utf-8" };
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url || "/", "http://localhost");
      if (url.pathname !== path || answered) {
        res.writeHead(404).end();
        return;
      }
      answered = true;
      const error = url.searchParams.get("error_description") || url.searchParams.get("error");
      const code = url.searchParams.get(param);
      if (url.searchParams.get("state") !== state || error || !code) {
        res.writeHead(400, html).end(PAGE("Linking did not finish", "Close this tab and try again from Learn Studio."));
        finish(new Error(error ? `${what} failed: ${error}` : `${what} returned an unexpected answer.`));
        return;
      }
      try {
        const result = await onCode(code, url.searchParams);
        res.writeHead(200, html).end(PAGE("Linked", "You can close this tab and go back to Learn Studio."));
        finish(null, result);
      } catch (err) {
        res.writeHead(500, html).end(PAGE("Linking did not finish", "Close this tab and try again from Learn Studio."));
        finish(err);
      }
    });

    const timer = setTimeout(() => finish(new Error(`${what} timed out.`)), timeoutMs);
    function finish(err, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      server.close();
      if (err) reject(err);
      else resolve(result);
    }

    server.on("error", (err) =>
      finish(err && err.code === "EADDRINUSE" ? new Error(`Port ${port} is busy. Close the other sign-in and try again.`) : err)
    );
    server.listen(port, "127.0.0.1", async () => {
      try {
        await open();
      } catch (err) {
        finish(err);
      }
    });
  });
}

module.exports = { waitForCode };
