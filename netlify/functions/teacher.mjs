import { currentUser } from "./_lib/auth.mjs";
import { readDoc } from "./_lib/store.mjs";

// Header rules in netlify.toml cover the static page; a Function response does
// not inherit them, so the same protections are set here. Netlify documents
// this explicitly: [[headers]] and _headers only apply to files served from
// Netlify's own store, never to a Function response.
//
// The CSP is the same string netlify.toml sets for the static page. It has to
// be repeated rather than shared, since the two live in different runtimes.
// Keep the two in step: /teacher serves this bundle, so a loosening here that
// the static rule does not have (or the reverse) leaves the editor page with a
// different policy from the page students load.
const CSP =
  "default-src 'self'; script-src 'self' blob: 'unsafe-inline' 'unsafe-eval'; " +
  "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
  "font-src 'self' data:; connect-src 'self'; object-src 'none'; " +
  "base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

const PAGE_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store, must-revalidate",
  "x-robots-tag": "noindex, nofollow",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
  "content-security-policy": CSP,
};

// GET /teacher
// Unauthenticated: 401 with a plain HTML form. Never a redirect, so nothing is
// cached and no browser retries the request on its own.
export default async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  }

  const user = await currentUser(req);
  if (!user) return new Response(tokenPage(), { status: 401, headers: PAGE_HEADERS });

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

function tokenPage() {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Teacher sign-in</title>
<style>
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; background:#faf9f5; color:#1d1b16; font:15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  main { width:min(460px, 92vw); background:#fff; border-radius:12px; padding:28px; box-shadow:0 2px 12px rgba(0,0,0,.08); }
  h1 { margin:0 0 8px; font-size:19px; }
  p { margin:0 0 14px; color:#5a564c; font-size:13px; }
  input { width:100%; box-sizing:border-box; padding:10px 12px; font:14px ui-monospace, monospace; border:1px solid #d8d3c6; border-radius:8px; }
  button { margin-top:12px; width:100%; padding:10px 12px; font-size:14px; font-weight:600; color:#fff; background:#1d1b16; border:0; border-radius:8px; cursor:pointer; }
  #m { min-height:20px; margin:12px 0 0; font-size:13px; color:#8a2b2b; }
</style></head>
<body><main>
  <h1>Provide Netlify account token</h1>
  <p>This page needs a Netlify personal access token. It is checked against Netlify, then stored in an HttpOnly cookie for this session only, so you will paste it again next time.</p>
  <form id="f" autocomplete="off">
    <input id="t" type="password" placeholder="nfp_..." spellcheck="false" required>
    <button type="submit">Sign in</button>
  </form>
  <p id="m"></p>
</main>
<script>
document.getElementById('f').addEventListener('submit', async function (e) {
  e.preventDefault();
  var m = document.getElementById('m');
  m.style.color = '#5a564c';
  m.textContent = 'Checking…';
  try {
    var r = await fetch('/teacher/api/session', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: document.getElementById('t').value.trim() })
    });
    if (r.ok) { location.reload(); return; }
    var body = {};
    try { body = await r.json(); } catch (err) {}
    m.style.color = '#8a2b2b';
    m.textContent = body.error || ('Rejected (' + r.status + ')');
  } catch (err) {
    m.style.color = '#8a2b2b';
    m.textContent = 'Network error: ' + err.message;
  }
});
</script></body></html>`;
}
