import { readDoc } from "./_lib/store.mjs";
import { json } from "./_lib/auth.mjs";

// GET /data.json -> the whole document, as JSON, and nothing else.
// no-store matters: a cached copy would serve stale quizzes after a publish.
export default async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return json(405, { error: "method not allowed" }, { allow: "GET, HEAD" });
  }
  try {
    const { doc, rev } = await readDoc();
    return new Response(JSON.stringify(doc), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        etag: `"${rev}"`,
      },
    });
  } catch (err) {
    return json(500, { error: "could not read the quiz document", detail: String(err && err.message) });
  }
};
