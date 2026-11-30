// Hardcoded copy of sanitize-html: the functions install no runtime dependencies,
// and Netlify's runtime cannot require() the ESM-only htmlparser2 that the
// published package now depends on.
import sanitizeHtml from "./sanitize-html.cjs";

// The allowlist comes from an audit of all 380 questions in the shipped data:
// tags actually present are p, span, em, i, strong, br, div. Attributes present
// are class (51), id (9, the blank_<uuid> slots fillblank matches against) and
// style (2, both "text-decoration: underline").
const OPTIONS = {
  allowedTags: ["p", "div", "span", "em", "i", "strong", "br"],
  allowedAttributes: {
    "*": ["class", "id", "style"],
  },
  allowedStyles: {
    "*": {
      "text-decoration": [/^underline$/],
    },
  },
  // Drop a disallowed element's tag but keep its text content.
  disallowedTagsMode: "discard",
  // Nothing in this data links or embeds, so no schemes are allowed at all.
  allowedSchemes: [],
  allowedSchemesByTag: {},
  // Contents of these are removed entirely, not kept as text.
  nonTextTags: ["script", "style", "textarea", "option", "noscript", "iframe", "object", "embed", "template"],
};

export function sanitizeHtmlField(value) {
  if (typeof value !== "string" || value === "") return value;
  return sanitizeHtml(value, OPTIONS);
}

// Every field the page renders as HTML.
// A malformed upload is the validator's business, not a crash: fields that are
// not the expected shape are left alone and rejected later with a 400.
export function sanitizeDoc(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return doc;
  const out = structuredClone(doc);
  const quizzes = Array.isArray(out.quizzes) ? out.quizzes : [];
  for (const quiz of quizzes) {
    if (!quiz || typeof quiz !== "object") continue;
    const questions = Array.isArray(quiz.questions) ? quiz.questions : [];
    for (const q of questions) {
      if (!q || typeof q !== "object") continue;
      if (typeof q.body === "string") q.body = sanitizeHtmlField(q.body);
      for (const choice of Array.isArray(q.choices) ? q.choices : []) {
        if (choice && typeof choice.text === "string") choice.text = sanitizeHtmlField(choice.text);
      }
      for (const pair of Array.isArray(q.pairs) ? q.pairs : []) {
        if (pair && typeof pair.text === "string") pair.text = sanitizeHtmlField(pair.text);
      }
      for (const item of Array.isArray(q.items) ? q.items : []) {
        if (item && typeof item.text === "string") item.text = sanitizeHtmlField(item.text);
      }
      for (const category of Array.isArray(q.categories) ? q.categories : []) {
        if (category && typeof category.name === "string") category.name = sanitizeHtmlField(category.name);
      }
      if (q.feedback && typeof q.feedback === "object") {
        for (const field of ["correct", "incorrect", "neutral"]) {
          if (typeof q.feedback[field] === "string") {
            q.feedback[field] = sanitizeHtmlField(q.feedback[field]);
          }
        }
      }
    }
  }
  return out;
}

// The flashcard document renders front and back as HTML in the card view, so
// those two fields get the same allowlist. Topic, day and deck names are
// rendered as text, where markup is shown literally rather than parsed, so they
// are left exactly as typed.
export function sanitizeFlashcardsDoc(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return doc;
  const out = structuredClone(doc);
  for (const card of Array.isArray(out.cards) ? out.cards : []) {
    if (!card || typeof card !== "object") continue;
    if (typeof card.front === "string") card.front = sanitizeHtmlField(card.front);
    if (typeof card.back === "string") card.back = sanitizeHtmlField(card.back);
  }
  return out;
}
