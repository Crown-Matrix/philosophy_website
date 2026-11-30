import { readFlashcards, unquote } from "../_lib/store.mjs";
import { json } from "../_lib/auth.mjs";

// Same caching shape as /data.json, for the same reasons: the browser revalidates
// with a 304, a short shared window lets a class load from the edge, and the
// editor opts out with ?fresh so a stale revision cannot make its publish look
// like a conflict.
const CACHE = "public, max-age=0, s-maxage=30, stale-while-revalidate=30";
const FRESH = "private, no-store";

// GET /flashcards.json -> the flashcard document, as JSON, and nothing else.
// It is a separate document from /data.json: the cards are inserted by hand in
// the teacher editor, not derived from the quizzes.
export default async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return json(405, { error: "method not allowed" }, { allow: "GET, HEAD" });
  }
  try {
    const { doc, rev } = await readFlashcards();
    const etag = `"${rev}"`;
    const fresh = new URL(req.url).searchParams.has("fresh");
    const headers = { "cache-control": fresh ? FRESH : CACHE, etag };

    // The caller already holds this revision. Confirming that costs two
    // headers; the alternative is serializing and shipping the document so the
    // browser can throw it away.
    const candidates = String(req.headers.get("if-none-match") || "").split(",");
    if (candidates.some((tag) => unquote(tag) === "*" || unquote(tag) === unquote(etag))) {
      return new Response(null, { status: 304, headers });
    }

    return new Response(JSON.stringify(doc), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", ...headers },
    });
  } catch (err) {
    console.error("readFlashcards failed", err);
    return json(500, { error: "could not read the flashcard document" });
  }
};
