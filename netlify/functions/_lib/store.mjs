import { getStore } from "@netlify/blobs";
import { isDeepStrictEqual } from "node:util";
// _lib -> functions -> netlify -> project root, then the published documents.
import quizSeed from "../../../public/data.json";
import flashcardSeed from "../../../public/flashcards.json";

export const STORE_NAME = "quizstore";
export const KEY = "data";
export const FLASHCARD_KEY = "flashcards";
const KEEP_REVISIONS = 20;

// One descriptor per published document. Every read, write, revision snapshot
// and conflict decision below is driven from this table, so a third document
// would be one entry plus its two exported wrappers — never a second copy of
// the concurrency logic. The revision prefixes are distinct ("rev/" vs
// "rev-fc/") so the bounded snapshot log of one document can never prune the
// other's.
const DOCUMENTS = {
  quiz: { key: KEY, seed: quizSeed, revPrefix: "rev/" },
  flashcards: { key: FLASHCARD_KEY, seed: flashcardSeed, revPrefix: "rev-fc/" },
};

// Blobs returns ETags already wrapped in quotes, and anything that passes
// through Netlify's edge comes back as a weak tag prefixed with W/. Both are
// stripped at the boundary so the comparison is always bare hex on both
// sides; a surviving W/ made every publish look like a conflict.
export const unquote = (v) =>
  String(v == null ? "" : v)
    .trim()
    .replace(/^W\//i, "")
    .replace(/^"+|"+$/g, "");

// Strong consistency so a publish is visible to the very next student request.
export function store() {
  return getStore({ name: STORE_NAME, consistency: "strong" });
}

// Returns { doc, rev, seeded }. rev is the unquoted blob ETag, or "seed" when
// the blob does not exist yet and the shipped document is being served.
async function readDocument(kind) {
  const { key, seed } = DOCUMENTS[kind];
  const got = await store().getWithMetadata(key, { type: "json" });
  if (got && got.data) return { doc: got.data, rev: unquote(got.etag), seeded: false };
  return { doc: seed, rev: "seed", seeded: true };
}

// Writes the whole document. Returns { conflict: true, rev, doc } when the
// caller's baseRev is stale, so a publish can never silently clobber a newer
// one. Conflict responses carry the current document so the editor can merge.
//
// Netlify's set() reports modified:false even for writes it applies, so the
// outcome is decided by reading the document back and comparing it. That is
// also what makes republishing identical content a success instead of a
// spurious conflict.
async function writeDocument(kind, doc, baseRev) {
  const { key, seed, revPrefix } = DOCUMENTS[kind];
  const s = store();
  const body = JSON.stringify(doc);
  const base = unquote(baseRev);

  const current = await s.getWithMetadata(key, { type: "json" }).catch(() => null);
  const rawEtag = current && current.etag ? current.etag : null;
  const currentRev = rawEtag ? unquote(rawEtag) : "seed";

  // Nothing published yet: the first write must create the blob.
  if (!base || base === "seed") {
    if (rawEtag) return { conflict: true, rev: currentRev, doc: current.data };
    let writeError = null;
    await s.set(key, body, { onlyIfNew: true }).catch((err) => { writeError = err; });
    return confirm(kind, body, writeError);
  }

  // Decide the conflict explicitly rather than depending on how the storage
  // layer interprets a conditional write.
  if (currentRev !== base) {
    // No blob yet: the caller is looking at the seed, so hand that back.
    return { conflict: true, rev: currentRev, doc: current ? current.data : seed };
  }

  let writeError = null;
  await s.set(key, body, { onlyIfMatch: rawEtag }).catch((err) => { writeError = err; });
  return confirm(kind, body, writeError);
}

// Reads back what is actually stored and reports whether this write is the one
// that is live. Compared structurally: a store that reorders keys would
// otherwise turn every successful write into a phantom conflict.
async function confirm(kind, body, writeError) {
  const now = await readDocument(kind);
  if (!isDeepStrictEqual(JSON.parse(body), now.doc)) {
    // A failed write is not a conflict: say so instead of telling the editor
    // that someone else published.
    if (writeError) return { failed: true, message: String(writeError.message || writeError) };
    return { conflict: true, rev: now.rev, doc: now.doc };
  }
  await snapshot(store(), DOCUMENTS[kind].revPrefix, now.rev).catch(() => {});
  return { conflict: false, rev: now.rev };
}

// Keep a bounded, timestamped log of published revisions. Each entry records
// the revision id and when it went live, not the document itself: this is an
// audit trail, not a restore point. Failure here must never fail the publish.
async function snapshot(s, prefix, etag) {
  const key = `${prefix}${String(Date.now()).padStart(14, "0")}-${unquote(etag) || "unknown"}`;
  await s.set(key, JSON.stringify({ etag: unquote(etag), at: new Date().toISOString() }), { onlyIfNew: true });
  const listed = await s.list({ prefix });
  const keys = (listed.blobs || []).map((b) => b.key).sort();
  const excess = keys.slice(0, Math.max(0, keys.length - KEEP_REVISIONS));
  for (const k of excess) await s.delete(k).catch(() => {});
}

// ---- the quiz document ------------------------------------------------
export function readDoc() {
  return readDocument("quiz");
}

export function writeDoc(doc, baseRev) {
  return writeDocument("quiz", doc, baseRev);
}

// ---- the flashcard document -------------------------------------------
export function readFlashcards() {
  return readDocument("flashcards");
}

export function writeFlashcards(doc, baseRev) {
  return writeDocument("flashcards", doc, baseRev);
}
