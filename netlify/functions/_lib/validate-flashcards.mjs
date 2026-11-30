// Returns an array of error strings; empty means valid. The flashcard document
// is deliberately its own shape: decks own cards, and a card's front/back are
// plain HTML fields rather than a question the quiz engine has to grade. An
// empty card list is valid — that is the state of a fresh deck.
export function validateFlashcardsDoc(doc) {
  const errors = [];
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return ["document is not an object"];
  if (!Array.isArray(doc.decks)) errors.push("decks must be an array");
  if (!Array.isArray(doc.cards)) errors.push("cards must be an array");
  if (errors.length) return errors;

  const deckIds = new Set();
  for (const deck of doc.decks) {
    if (!deck || typeof deck !== "object") {
      errors.push("deck is not an object");
      continue;
    }
    if (typeof deck.id !== "string" || !deck.id) errors.push("deck missing id");
    else if (deckIds.has(deck.id)) errors.push(`duplicate deck id: ${deck.id}`);
    else deckIds.add(deck.id);
    if (typeof deck.name !== "string" || !deck.name.trim()) errors.push(`deck ${deck.id}: missing name`);
  }

  const cardIds = new Set();
  for (const card of doc.cards) {
    if (!card || typeof card !== "object") {
      errors.push("card is not an object");
      continue;
    }
    if (typeof card.id !== "string" || !card.id) {
      errors.push("card missing id");
      continue;
    }
    if (cardIds.has(card.id)) errors.push(`duplicate card id: ${card.id}`);
    cardIds.add(card.id);
    if (typeof card.front !== "string" || !card.front.trim()) errors.push(`card ${card.id}: missing front`);
    if (typeof card.back !== "string" || !card.back.trim()) errors.push(`card ${card.id}: missing back`);
    if (card.deckId != null && card.deckId !== "" && !deckIds.has(card.deckId)) {
      errors.push(`card ${card.id}: names unknown deck ${card.deckId}`);
    }
    if (card.topic != null && typeof card.topic !== "string") errors.push(`card ${card.id}: topic must be text`);
    if (card.day != null && typeof card.day !== "string") errors.push(`card ${card.id}: day must be text`);
  }

  return errors;
}
