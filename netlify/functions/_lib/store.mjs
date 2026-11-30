import { getStore } from "@netlify/blobs";
import { isDeepStrictEqual } from "node:util";
// _lib -> functions -> netlify -> project root, then the published data.json.
import seed from "../../../public/data.json";

export const STORE_NAME = "quizstore";
export const KEY = "data";
const REV_PREFIX = "rev/";
const KEEP_REVISIONS = 20;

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
// the blob does not exist yet and the shipped data.json is being served.
export async function readDoc() {
  const s = store();
  const got = await s.getWithMetadata(KEY, { type: "json" });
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
export async function writeDoc(doc, baseRev) {
  const s = store();
  const body = JSON.stringify(doc);
  const base = unquote(baseRev);

  const current = await s.getWithMetadata(KEY, { type: "json" }).catch(() => null);
  const rawEtag = current && current.etag ? current.etag : null;
  const currentRev = rawEtag ? unquote(rawEtag) : "seed";

  // Nothing published yet: the first write must create the blob.
  if (!base || base === "seed") {
    if (rawEtag) return { conflict: true, rev: currentRev, doc: current.data };
    await s.set(KEY, body, { onlyIfNew: true }).catch(() => {});
    return confirm(body);
  }

  // Decide the conflict explicitly rather than depending on how the storage
  // layer interprets a conditional write.
  if (currentRev !== base) {
    return { conflict: true, rev: currentRev, doc: current.data };
  }

  await s.set(KEY, body, { onlyIfMatch: rawEtag }).catch(() => {});
  return confirm(body);
}

// Reads back what is actually stored and reports whether this write is the one
// that is live. Compared structurally: a store that reorders keys would
// otherwise turn every successful write into a phantom conflict.
async function confirm(body) {
  const now = await readDoc();
  if (!isDeepStrictEqual(JSON.parse(body), now.doc)) {
    return { conflict: true, rev: now.rev, doc: now.doc };
  }
  await snapshot(store(), now.rev).catch(() => {});
  return { conflict: false, rev: now.rev };
}

// Keep a bounded history of published revisions so a bad publish is
// recoverable. Failure here must never fail the publish itself.
async function snapshot(s, etag) {
  const key = `${REV_PREFIX}${String(Date.now()).padStart(14, "0")}-${unquote(etag) || "unknown"}`;
  await s.set(key, JSON.stringify({ etag: unquote(etag), at: new Date().toISOString() }), { onlyIfNew: true });
  const listed = await s.list({ prefix: REV_PREFIX });
  const keys = (listed.blobs || []).map((b) => b.key).sort();
  const excess = keys.slice(0, Math.max(0, keys.length - KEEP_REVISIONS));
  for (const k of excess) await s.delete(k).catch(() => {});
}
