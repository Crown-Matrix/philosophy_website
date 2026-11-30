import { currentUser, json } from "./_lib/auth.mjs";
import { sanitizeDoc } from "./_lib/sanitize.mjs";
import { validateDoc } from "./_lib/validate.mjs";
import { writeDoc } from "./_lib/store.mjs";

// POST /teacher/api/publish  { doc, baseRev }
// The whole document is uploaded every time, so adds, removals, renames and
// reorders are all just part of one write.
export default async (req) => {
  if (req.method !== "POST") {
    return json(405, { error: "method not allowed" }, { allow: "POST" });
  }

  const user = await currentUser(req);
  if (!user) return json(401, { error: "not authenticated" });

  let body;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "invalid JSON body" });
  }

  const incoming = body?.doc;

  // Sanitize first, then validate what will actually be stored: sanitizing can
  // empty a field (a body made only of markup), and validating before that
  // would let a blank question through to the live site.
  const doc = sanitizeDoc(incoming);
  if (!doc || typeof doc !== "object") return json(400, { error: "invalid document" });
  doc.version = 2;

  // count is derived from the questions, so repair it before validating: a
  // client that carries a stale count should not be rejected for a field that
  // the server is about to rewrite anyway.
  for (const quiz of Array.isArray(doc.quizzes) ? doc.quizzes : []) {
    if (quiz && Array.isArray(quiz.questions)) quiz.count = quiz.questions.length;
  }

  const errors = validateDoc(doc);
  if (errors.length) {
    return json(400, { error: "invalid document", errors: errors.slice(0, 25) });
  }

  const result = await writeDoc(doc, String(body.baseRev || ""));
  if (result.failed) {
    console.error("publish write failed:", result.message);
    return json(500, { error: "could not save the document" });
  }
  if (result.conflict) {
    return json(409, {
      error: "someone else published first",
      rev: result.rev,
      doc: result.doc,
    });
  }

  return json(200, {
    ok: true,
    rev: result.rev,
    doc,
    counts: {
      units: doc.units.length,
      quizzes: doc.quizzes.length,
      questions: doc.quizzes.reduce((n, q) => n + q.questions.length, 0),
    },
  });
};
