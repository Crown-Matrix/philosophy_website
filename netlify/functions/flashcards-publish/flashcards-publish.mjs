import { currentUser, json } from "../_lib/auth.mjs";
import { sanitizeFlashcardsDoc } from "../_lib/sanitize.mjs";
import { validateFlashcardsDoc } from "../_lib/validate-flashcards.mjs";
import { writeFlashcards } from "../_lib/store.mjs";

// POST /teacher/api/flashcards-publish  { doc, baseRev }
// The whole flashcard document is uploaded every time, so adds and removals are
// all part of one write. It is a separate endpoint from /teacher/api/publish so
// a flashcard edit can never touch the quiz document, and a stale revision in
// one can never block a publish in the other.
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

  // Sanitize first, then validate what will actually be stored: sanitizing can
  // empty a field (a front made only of markup), and validating before that
  // would let a blank card through to the live site.
  const doc = sanitizeFlashcardsDoc(body?.doc);
  if (!doc || typeof doc !== "object") return json(400, { error: "invalid document" });
  doc.version = 1;

  const errors = validateFlashcardsDoc(doc);
  if (errors.length) {
    return json(400, { error: "invalid document", errors: errors.slice(0, 25) });
  }

  const result = await writeFlashcards(doc, String(body.baseRev || ""));
  if (result.failed) {
    console.error("flashcard write failed:", result.message);
    return json(500, { error: "could not save the flashcard document" });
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
    counts: { decks: doc.decks.length, cards: doc.cards.length },
  });
};
