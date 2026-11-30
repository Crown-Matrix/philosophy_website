const TYPES = new Set(["choice", "tf", "fillblank", "multi", "categorization", "matching"]);
const ALGOS = new Set(["TextCloseEnough", "TextContainsAnswer"]);

// Returns an array of error strings; empty means valid.
// Deliberately checks invariants the whole app depends on (unique ids, counts,
// answer references) and leaves per-type presentation details alone so an
// unusual but renderable question is not rejected.
export function validateDoc(doc) {
  const errors = [];
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return ["document is not an object"];
  if (!Array.isArray(doc.units)) errors.push("units must be an array");
  if (!Array.isArray(doc.quizzes)) errors.push("quizzes must be an array");
  if (errors.length) return errors;
  if (doc.units.length === 0) errors.push("units is empty");
  if (doc.quizzes.length === 0) errors.push("quizzes is empty");

  const unitIds = new Set();
  const quizIds = new Set();
  const questionIds = new Set();

  for (const unit of doc.units) {
    if (!unit || typeof unit !== "object") {
      errors.push("unit is not an object");
      continue;
    }
    if (typeof unit.id !== "string" || !unit.id) errors.push("unit missing id");
    else if (unitIds.has(unit.id)) errors.push(`duplicate unit id: ${unit.id}`);
    else unitIds.add(unit.id);
    if (!Array.isArray(unit.quizIds)) errors.push(`unit ${unit.id}: quizIds must be an array`);
  }

  for (const quiz of doc.quizzes) {
    if (!quiz || typeof quiz !== "object") {
      errors.push("quiz is not an object");
      continue;
    }
    if (typeof quiz.id !== "string" || !quiz.id) {
      errors.push("quiz missing id");
      continue;
    }
    if (quizIds.has(quiz.id)) errors.push(`duplicate quiz id: ${quiz.id}`);
    quizIds.add(quiz.id);
    if (!Array.isArray(quiz.questions)) {
      errors.push(`quiz ${quiz.id}: questions must be an array`);
      continue;
    }
    // count is derived by the server before validation, so it is not checked
    // here; a stale count reaches this point already repaired.
    for (const q of quiz.questions) {
      if (!q || typeof q !== "object") {
        errors.push(`quiz ${quiz.id}: question is not an object`);
        continue;
      }
      if (typeof q.id !== "string" || !q.id) {
        errors.push(`quiz ${quiz.id}: question missing id`);
        continue;
      }
      if (questionIds.has(q.id)) errors.push(`duplicate question id: ${q.id}`);
      questionIds.add(q.id);
      if (!TYPES.has(q.type)) {
        errors.push(`question ${q.id}: unknown type ${JSON.stringify(q.type)}`);
        continue;
      }
      if (typeof q.body !== "string" || q.body === "") errors.push(`question ${q.id}: missing body`);
      if (q.type === "choice" || q.type === "multi") {
        if (!Array.isArray(q.choices) || q.choices.length < 2) {
          errors.push(`question ${q.id}: needs at least 2 choices`);
        } else {
          const ids = new Set();
          for (const c of q.choices) {
            if (!c || typeof c.id !== "string" || !c.id) errors.push(`question ${q.id}: choice missing id`);
            else if (ids.has(c.id)) errors.push(`question ${q.id}: duplicate choice id ${c.id}`);
            else ids.add(c.id);
          }
          if (q.type === "choice") {
            if (typeof q.correct !== "string" || !ids.has(q.correct)) {
              errors.push(`question ${q.id}: correct does not name one of its choices`);
            }
          } else {
            if (!Array.isArray(q.correct)) errors.push(`question ${q.id}: multi correct must be an array`);
            else {
              // An empty list makes the score 0/0 at render time.
              if (q.correct.length === 0) {
                errors.push(`question ${q.id}: multi needs at least one correct choice`);
              }
              for (const c of q.correct) {
                if (!ids.has(c)) errors.push(`question ${q.id}: correct names unknown choice ${c}`);
              }
            }
          }
        }
      }
      if (q.type === "tf" && typeof q.correct !== "boolean") {
        errors.push(`question ${q.id}: tf correct must be a boolean`);
      }
      if (q.type === "fillblank") {
        if (!Array.isArray(q.blanks) || q.blanks.length === 0) {
          errors.push(`question ${q.id}: fillblank needs blanks`);
        } else {
          for (const b of q.blanks) {
            if (!b || typeof b.id !== "string" || !b.id) errors.push(`question ${q.id}: blank missing id`);
            // An empty answer would match any input (r.includes('') is true).
            if (!b || typeof b.answer !== "string" || !b.answer.trim()) {
              errors.push(`question ${q.id}: blank missing answer`);
            }
            if (b && b.algo != null && !ALGOS.has(b.algo)) {
              errors.push(`question ${q.id}: unknown blank algo ${JSON.stringify(b.algo)}`);
            }
            // The page renders one input per blank_<id> span in the body. A
            // blank that the body never mentions is a question no one can answer.
            if (b && typeof b.id === "string" && b.id && typeof q.body === "string" && !q.body.includes(`blank_${b.id}`)) {
              errors.push(`question ${q.id}: blank ${b.id} does not appear in the body`);
            }
          }
        }
      }
      // The page maps over these fields directly when rendering and grading,
      // so a missing or dangling one takes the question down for every student.
      if (q.type === "matching") {
        const pairIds = new Set();
        if (!Array.isArray(q.pairs) || q.pairs.length === 0) {
          errors.push(`question ${q.id}: matching needs pairs`);
        } else {
          for (const p of q.pairs) {
            if (!p || typeof p.id !== "string" || !p.id) errors.push(`question ${q.id}: pair missing id`);
            else if (pairIds.has(p.id)) errors.push(`question ${q.id}: duplicate pair id ${p.id}`);
            else pairIds.add(p.id);
            if (!p || typeof p.text !== "string" || !p.text.trim()) errors.push(`question ${q.id}: pair missing text`);
            if (!p || typeof p.answer !== "string" || !p.answer.trim()) errors.push(`question ${q.id}: pair missing answer`);
          }
        }
        if (!Array.isArray(q.answers) || q.answers.length === 0) {
          errors.push(`question ${q.id}: matching needs answers`);
        } else {
          const offered = new Set();
          for (const a of q.answers) {
            if (typeof a !== "string" || !a.trim()) errors.push(`question ${q.id}: matching answer must be text`);
            else offered.add(a);
          }
          for (const p of Array.isArray(q.pairs) ? q.pairs : []) {
            if (p && typeof p.answer === "string" && p.answer && !offered.has(p.answer)) {
              errors.push(`question ${q.id}: pair ${p.id} answer is not one of the offered answers`);
            }
          }
        }
      }
      if (q.type === "categorization") {
        const catIds = new Set();
        const itemIds = new Set();
        if (!Array.isArray(q.categories) || q.categories.length === 0) {
          errors.push(`question ${q.id}: categorization needs categories`);
        } else {
          for (const c of q.categories) {
            if (!c || typeof c.id !== "string" || !c.id) errors.push(`question ${q.id}: category missing id`);
            else if (catIds.has(c.id)) errors.push(`question ${q.id}: duplicate category id ${c.id}`);
            else catIds.add(c.id);
            if (!c || typeof c.name !== "string" || !c.name.trim()) errors.push(`question ${q.id}: category missing name`);
          }
        }
        if (!Array.isArray(q.items) || q.items.length === 0) {
          errors.push(`question ${q.id}: categorization needs items`);
        } else {
          for (const it of q.items) {
            if (!it || typeof it.id !== "string" || !it.id) errors.push(`question ${q.id}: item missing id`);
            else if (itemIds.has(it.id)) errors.push(`question ${q.id}: duplicate item id ${it.id}`);
            else itemIds.add(it.id);
            if (!it || typeof it.text !== "string" || !it.text.trim()) errors.push(`question ${q.id}: item missing text`);
            if (it && it.cat && !catIds.has(it.cat)) errors.push(`question ${q.id}: item ${it.id} names unknown category ${it.cat}`);
          }
        }
      }
    }
  }

  const quizUnit = new Map();
  for (const unit of doc.units) {
    for (const qid of Array.isArray(unit.quizIds) ? unit.quizIds : []) {
      if (!quizIds.has(qid)) errors.push(`unit ${unit.id}: references unknown quiz ${qid}`);
      const seen = quizUnit.get(qid);
      if (seen && seen !== unit.id) errors.push(`quiz ${qid} is listed in both ${seen} and ${unit.id}`);
      else quizUnit.set(qid, unit.id);
    }
  }

  return errors;
}
