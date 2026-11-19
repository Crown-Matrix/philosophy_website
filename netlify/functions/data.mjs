import { readDoc } from "./_lib/store.mjs";
import { json } from "./_lib/auth.mjs";

// The browser may keep this document but must ask before reusing it, so a
// page load costs a 304 rather than 60 kB of JSON. The document is the same
// for every visitor, so a short shared-cache window lets a class loading at
// once hit the edge instead of the Function; 30 s is short enough that a
// publish is visible before the next page view. The editor opts out with
// ?fresh, because a stale revision would make its next publish look like a
// conflict.
const CACHE = "public, max-age=0, s-maxage=30, stale-while-revalidate=30";
const FRESH = "private, no-store";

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
    const fresh = new URL(req.url).searchParams.has("fresh");
    const headers = { "cache-control": fresh ? FRESH : CACHE, etag };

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
