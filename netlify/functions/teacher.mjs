import { currentUser } from "./_lib/auth.mjs";
import { PAGE_HEADERS, tokenPageHtml } from "./_lib/page.mjs";
import { readDoc } from "./_lib/store.mjs";

// GET /teacher
// Unauthenticated: 401 with a plain HTML form. Never a redirect, so nothing is
// cached and no browser retries the request on its own.
export default async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  }

  const user = await currentUser(req);
  if (!user) return new Response(tokenPageHtml(), { status: 401, headers: PAGE_HEADERS });

  const url = new URL(req.url);
  const res = await fetch(new URL("/index.html", url.origin), { headers: { "cache-control": "no-cache" } });
  if (!res.ok) return new Response("index.html could not be loaded", { status: 502, headers: PAGE_HEADERS });

  // Edit mode is enabled by the page itself from location.pathname === '/teacher',
  // which the server has already authorised by getting this far.
  //
  // The revision is injected here rather than left to the ETag the page would
  // read from /data.json: that response passes through the edge, which rewrites
  // the tag into a weak one (W/"...") that no longer equals the blob's ETag.
  // The server is the only party that knows the real one, so it hands it over.
  let html = await res.text();
  try {
    const { rev } = await readDoc();
    const injected = `window.__P23_REV = ${JSON.stringify(rev)};`;
    const marker = "window.__P23_REV = '';";
    if (html.includes(marker)) html = html.replace(marker, injected);
  } catch (err) {
    // Leave the page as-is; it still falls back to the ETag on /data.json.
    console.warn("could not inject the revision", err);
  }

  return new Response(html, { status: 200, headers: PAGE_HEADERS });
};
