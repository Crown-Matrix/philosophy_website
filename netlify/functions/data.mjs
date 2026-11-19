import { readDoc } from "./_lib/store.mjs";
import { json } from "./_lib/auth.mjs";

// The browser may keep this document but must ask before reusing it, and no
// shared cache may hand one visitor's copy to another (a stale one would also
// make every publish look like a conflict, because the editor compares against
// this revision). Reading it back unconditionally, as no-store forced, meant
// re-sending 60 kB of JSON on every single page load.
const CACHE = "private, no-cache, max-age=0, must-revalidate";

// Blobs returns ETags already wrapped in quotes, and the edge can hand them
// back weak (W/"..."), so both sides are compared bare. The client strips the
// same prefix when it reads the revision out of this response.
const bare = (v) =>
  String(v == null ? "" : v)
    .trim()
    .replace(/^W\//i, "")
    .replace(/^"+|"+$/g, "");

// GET /data.json -> the whole document, as JSON, and nothing else.
export default async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return json(405, { error: "method not allowed" }, { allow: "GET, HEAD" });
  }
  try {
    const { doc, rev } = await readDoc();
    const etag = `"${rev}"`;
    const headers = { "cache-control": CACHE, etag };

    // The caller already holds this revision. Confirming that costs two
    // headers; the alternative is serializing and shipping the document so the
    // browser can throw it away.
    // "*" matches any current representation, and this resource always exists.
    const candidates = String(req.headers.get("if-none-match") || "").split(",");
    if (candidates.some((tag) => bare(tag) === "*" || bare(tag) === bare(etag))) {
      return new Response(null, { status: 304, headers });
    }

    return new Response(JSON.stringify(doc), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", ...headers },
    });
  } catch (err) {
    return json(500, { error: "could not read the quiz document", detail: String(err && err.message) });
  }
};
