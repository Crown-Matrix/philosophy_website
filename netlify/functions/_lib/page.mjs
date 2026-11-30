// Shared by the gated teacher pages. Header rules in netlify.toml cover static
// files; a Function response does not inherit them, so each page sets the same
// protections here. Netlify documents this explicitly: [[headers]] and
// _headers only apply to files served from Netlify's own store, never to a
// Function response.
//
// The CSP is the same string netlify.toml sets for the static page. It has to
// be repeated rather than shared, since the two live in different runtimes.
// Keep the two in step: /teacher serves the student bundle, so a loosening
// here that the static rule does not have (or the reverse) leaves the editor
// page with a different policy from the page students load.
const CSP =
  "default-src 'self'; script-src 'self' blob: 'unsafe-inline' 'unsafe-eval'; " +
  "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
  "font-src 'self' data:; connect-src 'self'; object-src 'none'; " +
  "base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

export const PAGE_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store, must-revalidate",
  "x-robots-tag": "noindex, nofollow",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
  "content-security-policy": CSP,
};

// The 401 body for any gated page. Never a redirect, so nothing is cached and
// no browser retries the request on its own.
export function tokenPageHtml() {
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
