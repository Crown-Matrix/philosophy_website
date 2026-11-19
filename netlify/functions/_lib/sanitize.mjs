import sanitizeHtml from "sanitize-html";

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
export function sanitizeDoc(doc) {
  const out = structuredClone(doc);
  for (const quiz of out.quizzes || []) {
    for (const q of quiz.questions || []) {
      if (typeof q.body === "string") q.body = sanitizeHtmlField(q.body);
      for (const choice of q.choices || []) {
        if (typeof choice.text === "string") choice.text = sanitizeHtmlField(choice.text);
      }
      for (const pair of q.pairs || []) {
        if (typeof pair.text === "string") pair.text = sanitizeHtmlField(pair.text);
      }
      for (const item of q.items || []) {
        if (typeof item.text === "string") item.text = sanitizeHtmlField(item.text);
      }
      for (const category of q.categories || []) {
        if (typeof category.name === "string") category.name = sanitizeHtmlField(category.name);
      }
      if (q.feedback && typeof q.feedback === "object") {
        if (typeof q.feedback.incorrect === "string") {
          q.feedback.incorrect = sanitizeHtmlField(q.feedback.incorrect);
        }
        if (typeof q.feedback.neutral === "string") {
          q.feedback.neutral = sanitizeHtmlField(q.feedback.neutral);
        }
      }
    }
  }
  return out;
}
