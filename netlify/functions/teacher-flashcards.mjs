import { currentUser } from "./_lib/auth.mjs";
import { PAGE_HEADERS, tokenPageHtml } from "./_lib/page.mjs";
import { readFlashcards } from "./_lib/store.mjs";

// GET /teacher/flashcards
// The flashcard set has its own editor instead of living inside the quiz
// bundle: cards are inserted by hand, one front/back at a time, and publishing
// writes /flashcards.json only. That keeps the two documents independent — a
// card edit can never rewrite the quiz data, and a stale quiz revision cannot
// block a flashcard publish.
export default async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  }

  const user = await currentUser(req);
  if (!user) return new Response(tokenPageHtml(), { status: 401, headers: PAGE_HEADERS });

  let doc;
  let rev = "";
  try {
    const got = await readFlashcards();
    doc = got.doc;
    rev = got.rev;
  } catch (err) {
    console.error("readFlashcards failed", err);
    return new Response("The flashcard document could not be read", { status: 502, headers: PAGE_HEADERS });
  }

  // The document and its revision are injected rather than fetched: the server
  // is the only party that knows the blob's real ETag, and handing the page the
  // revision it is editing is what makes a conflicting publish detectable.
  // "<" is escaped so no field can close the script tag.
  const docJson = JSON.stringify(doc).replace(/</g, "\\u003c");
  return new Response(pageHtml(docJson, JSON.stringify(rev)), { status: 200, headers: PAGE_HEADERS });
};

function pageHtml(docJson, revJson) {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Flashcards · Teacher</title>
<style>
  /* Same theme as the rest of the site: the Modernist tokens and components. */
  :root {
    --color-bg: #f3f2f2;
    --color-surface: #eae9e9;
    --color-text: #201e1d;
    --color-accent: #ec3013;
    --color-accent-600: #dd2b0f;
    --color-accent-700: #ae1800;
    --color-accent-800: #7c1405;
    --color-divider: color-mix(in srgb, #201e1d 40%, transparent);
    --font-heading: "Archivo", system-ui, sans-serif;
    --font-body: "Archivo", system-ui, sans-serif;
    --shadow-md: 0 3px 10px color-mix(in srgb, #2d2b2b 16%, transparent);
    --shadow-lg: 0 12px 32px color-mix(in srgb, #2d2b2b 22%, transparent);
    color-scheme: light;
  }
  :root[data-theme="dark"] {
      --color-bg: #161515;
      --color-surface: #232121;
      --color-text: #ece9e8;
      --color-accent: #ff563c;
      --color-accent-600: #ff6b52;
      --color-accent-700: #ff8a76;
      --color-accent-800: #ffb4a6;
      --color-divider: color-mix(in srgb, #ece9e8 28%, transparent);
      --shadow-md: 0 3px 10px rgba(0, 0, 0, .55);
      --shadow-lg: 0 12px 32px rgba(0, 0, 0, .65);
      color-scheme: dark;
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--color-bg); color: var(--color-text); font: 15px/1.55 var(--font-body); }
  ::selection { background: color-mix(in srgb, var(--color-accent) 30%, transparent); }
  :focus { outline: none; }
  :focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
  main { width: min(960px, 94vw); margin: 0 auto; padding: 32px 0 80px; }
  header { display: flex; align-items: baseline; gap: 14px; flex-wrap: wrap; margin-bottom: 6px; }
  h1, h2 { font-family: var(--font-heading); font-weight: 800; letter-spacing: -0.015em; }
  h1 { font-size: 32px; line-height: 1.12; margin: 0; }
  .kicker { font-size: 11px; letter-spacing: 0.12em; font-weight: 800; color: var(--color-accent); }
  .sub { color: color-mix(in srgb, var(--color-text) 55%, transparent); font-size: 13px; margin: 4px 0 22px; max-width: 70ch; }
  a { color: var(--color-accent); text-underline-offset: 3px; }
  a:hover { color: var(--color-accent-600); }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; padding: 1px 4px; background: color-mix(in srgb, var(--color-text) 8%, transparent); }
  .panel { background: var(--color-surface); border: 1px solid var(--color-divider); padding: 20px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
  label { display: block; font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: color-mix(in srgb, var(--color-text) 70%, transparent); margin-bottom: 5px; }
  input, textarea, select { width: 100%; min-height: 36px; padding: 6px 10px; font: inherit; font-size: 14px; color: var(--color-text); background: var(--color-bg); border: 1px solid var(--color-divider); border-radius: 0; }
  input:hover, textarea:hover, select:hover { border-color: color-mix(in srgb, var(--color-text) 45%, transparent); }
  input:focus-visible, textarea:focus-visible, select:focus-visible { border-color: var(--color-accent); outline-offset: 0; }
  textarea { min-height: 76px; resize: vertical; }
  .actions { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-top: 14px; }
  .keep { display: inline-flex; align-items: center; gap: 7px; margin: 0; font-size: 12px; font-weight: 600; letter-spacing: 0; text-transform: none; color: color-mix(in srgb, var(--color-text) 55%, transparent); cursor: pointer; user-select: none; }
  .keep input { width: auto; min-height: 0; margin: 0; padding: 0; border: 0; background: none; accent-color: var(--color-accent); cursor: pointer; }
  button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 8px 14px; font-family: var(--font-heading); font-weight: 800; font-size: 14px; line-height: 1.2; color: #fff; background: var(--color-accent); border: 1px solid transparent; border-radius: 0; cursor: pointer; }
  button:hover { background: var(--color-accent-600); }
  button:active { background: var(--color-accent-700); }
  button.secondary { background: transparent; color: var(--color-text); border-color: var(--color-divider); }
  button.secondary:hover { background: color-mix(in srgb, var(--color-text) 7%, transparent); }
  button:disabled { opacity: .45; cursor: not-allowed; }
  #status { font-size: 13px; font-weight: 800; }
  #status.err { color: var(--color-accent-800); }
  #status.ok { color: #27602c; }
  h2 { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: color-mix(in srgb, var(--color-text) 60%, transparent); margin: 26px 0 8px; }
  .row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; align-items: start; padding: 12px 0; border-bottom: 1px solid var(--color-divider); }
  .front { font-weight: 600; font-size: 15px; overflow-wrap: anywhere; }
  .back { font-size: 13px; color: color-mix(in srgb, var(--color-text) 70%, transparent); overflow-wrap: anywhere; margin-top: 2px; }
  .meta { font-size: 11px; color: color-mix(in srgb, var(--color-text) 55%, transparent); margin-top: 3px; }
  .empty { font-size: 13px; color: color-mix(in srgb, var(--color-text) 55%, transparent); padding: 10px 0; }
  .savebar { position: sticky; bottom: 0; margin-top: 26px; background: var(--color-surface); border: 2px solid var(--color-text); padding: 14px 18px; display: flex; gap: 14px; align-items: center; flex-wrap: wrap; box-shadow: var(--shadow-lg); }
  .savebar .spacer { flex: 1; }
  :root[data-theme="dark"] #status.ok { color: #8fd19a; }
  #theme-toggle { position: fixed; right: 14px; bottom: 14px; z-index: 9999; width: 40px; height: 40px; padding: 0; border-radius: 50%; border: 1px solid var(--color-divider); background: var(--color-surface); color: var(--color-text); font: 400 18px/1 var(--font-body); cursor: pointer; box-shadow: var(--shadow-md); }
  #theme-toggle:hover { border-color: var(--color-accent); }
</style><script id="p23-theme-boot">
(function () {
  var KEY = 'p23.theme';
  function apply(t) {
    var root = document.documentElement;
    if (t === 'dark') root.setAttribute('data-theme', 'dark');
    else root.removeAttribute('data-theme');
    var btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.textContent = t === 'dark' ? '\u2600' : '\u263e';
      btn.title = btn.ariaLabel = t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    }
  }
  function resolve() {
    try { var saved = localStorage.getItem(KEY); if (saved === 'dark' || saved === 'light') return saved; } catch (e) {}
    try { if (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) return 'dark'; } catch (e) {}
    return 'light';
  }
  var theme = resolve();
  apply(theme);
  function addButton() {
    if (document.getElementById('theme-toggle')) return;
    var btn = document.createElement('button');
    btn.id = 'theme-toggle';
    btn.type = 'button';
    btn.addEventListener('click', function () {
      theme = theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(KEY, theme); } catch (e) {}
      apply(theme);
    });
    document.body.appendChild(btn);
    apply(theme);
  }
  if (document.body) addButton();
  else document.addEventListener('DOMContentLoaded', addButton);
  if (window.matchMedia) {
    try {
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function (e) {
        var saved = null;
        try { saved = localStorage.getItem(KEY); } catch (err) {}
        if (!saved) { theme = e.matches ? 'dark' : 'light'; apply(theme); }
      });
    } catch (e) {}
  }
})();
</script></head>
<body><main>
  <header>
    <div>
      <div class="kicker">STUDY MODE · TEACHER</div>
      <h1>Flashcards</h1>
    </div>
    <div style="margin-left:auto;display:flex;gap:16px;font-size:13px">
      <a href="/teacher">Go back to regular quiz section</a>
      <a href="/flashcards">Go back to Student flashcards</a>
    </div>
  </header>
  <p class="sub">Cards here are the flashcard set itself, saved to <code>/flashcards.json</code>. They are not quiz questions: adding one here never touches the quiz data. Front and back accept plain text (blank lines become paragraphs).</p>

  <div class="panel">
    <form id="add" autocomplete="off">
      <div class="grid">
        <div>
          <label for="f-deck">Deck</label>
          <select id="f-deck"></select>
        </div>
        <div id="newdeck-wrap" hidden>
          <label for="f-newdeck">New deck name</label>
          <input id="f-newdeck" maxlength="80" placeholder="e.g. Utilitarianism">
        </div>
        <div>
          <label for="f-topic">Topic</label>
          <input id="f-topic" maxlength="120" placeholder="e.g. Frankfurt on bullshit">
        </div>
        <div>
          <label for="f-day">Day (optional)</label>
          <input id="f-day" maxlength="40" placeholder="e.g. Aug 21">
        </div>
      </div>
      <div class="grid" style="margin-top:12px">
        <div>
          <label for="f-front">Front</label>
          <textarea id="f-front" placeholder="The question side"></textarea>
        </div>
        <div>
          <label for="f-back">Back</label>
          <textarea id="f-back" placeholder="The answer side"></textarea>
        </div>
      </div>
      <div class="actions">
        <button type="submit">Add card</button>
        <label class="keep" for="f-keep"><input type="checkbox" id="f-keep" checked> Keep topic &amp; day for the next card</label>
        <span id="status" role="status" aria-live="polite"></span>
      </div>
    </form>
  </div>

  <div id="list"></div>

  <div class="savebar">
    <div><strong id="count"></strong><div class="meta" id="dirty"></div></div>
    <div class="spacer"></div>
    <button id="publish" type="button">Publish flashcards</button>
  </div>
</main>

<script>window.__FLASH_DOC = ${docJson}; window.__FLASH_REV = ${revJson};</script>
<script>
(function () {
  var doc = window.__FLASH_DOC;
  if (!doc || typeof doc !== 'object') doc = { version:1, decks:[], cards:[] };
  if (!Array.isArray(doc.decks)) doc.decks = [];
  if (!Array.isArray(doc.cards)) doc.cards = [];
  var rev = window.__FLASH_REV || '';
  var dirty = false;
  var publishing = false;
  var restored = false;

  // Staged cards belong to the browser, not the server: nothing here is
  // published yet, so the draft lives in localStorage under one key and is
  // dropped the moment a publish succeeds. Failure to read or write it (private
  // mode, quota) must never stop the editor from working.
  var DRAFT_KEY = 'p23.flashcardDraft';

  var list = document.getElementById('list');
  var deckSel = document.getElementById('f-deck');
  var newWrap = document.getElementById('newdeck-wrap');
  var newDeck = document.getElementById('f-newdeck');
  var fTopic = document.getElementById('f-topic');
  var fDay = document.getElementById('f-day');
  var fFront = document.getElementById('f-front');
  var fBack = document.getElementById('f-back');
  var fKeep = document.getElementById('f-keep');
  var statusEl = document.getElementById('status');
  var countEl = document.getElementById('count');
  var dirtyEl = document.getElementById('dirty');
  var publishBtn = document.getElementById('publish');

  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ rev: rev, doc: doc, at: Date.now() }));
    } catch (e) {}
  }

  function clearDraft() {
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
  }

  function readDraft() {
    var raw = null;
    try { raw = localStorage.getItem(DRAFT_KEY); } catch (e) { return null; }
    if (!raw) return null;
    try {
      var d = JSON.parse(raw);
      if (!d || !d.doc || !Array.isArray(d.doc.decks) || !Array.isArray(d.doc.cards)) { clearDraft(); return null; }
      return d;
    } catch (e) {
      clearDraft();
      return null;
    }
  }

  function setStatus(msg, kind) {
    statusEl.textContent = msg || '';
    statusEl.className = kind || '';
  }

  function strip(html) {
    try {
      return String(new DOMParser().parseFromString(String(html == null ? '' : html), 'text/html').body.textContent || '').trim();
    } catch (e) {
      return String(html == null ? '' : html);
    }
  }

  // Plain text in, paragraphs out: the same shape the quiz bodies use, so the
  // card view's sanitizer and renderer treat both documents alike.
  function toHtml(text) {
    var s = String(text == null ? '' : text).trim();
    if (!s) return '';
    return s.split(/\\n{2,}/).map(function (para) {
      var safe = para.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return '<p>' + safe.replace(/\\n/g, '<br>') + '</p>';
    }).join('');
  }

  function deckName(id) {
    for (var i = 0; i < doc.decks.length; i++) if (doc.decks[i].id === id) return doc.decks[i].name;
    return '';
  }

  function newId(prefix) {
    return prefix + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  function renderDecks() {
    var keep = deckSel.value;
    deckSel.textContent = '';
    doc.decks.forEach(function (deck) {
      var o = document.createElement('option');
      o.value = deck.id;
      o.textContent = deck.name;
      deckSel.appendChild(o);
    });
    var add = document.createElement('option');
    add.value = '__new';
    add.textContent = '+ New deck…';
    deckSel.appendChild(add);
    if (keep && (keep === '__new' || doc.decks.some(function (d) { return d.id === keep; }))) deckSel.value = keep;
    newWrap.hidden = deckSel.value !== '__new';
  }

  function cardRow(card) {
    var row = document.createElement('div');
    row.className = 'row';

    var left = document.createElement('div');
    var front = document.createElement('div');
    front.className = 'front';
    front.textContent = strip(card.front) || '(empty front)';
    var back = document.createElement('div');
    back.className = 'back';
    back.textContent = strip(card.back) || '(empty back)';
    var meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = [card.topic, card.day].filter(Boolean).join(' · ') || 'no topic';
    left.appendChild(front);
    left.appendChild(back);
    left.appendChild(meta);

    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'secondary';
    del.textContent = 'Delete';
    del.addEventListener('click', function () {
      if (!confirm('Delete this card from the set?')) return;
      doc.cards = doc.cards.filter(function (c) { return c.id !== card.id; });
      dirty = true;
      saveDraft();
      render();
      setStatus('Card removed. Publish to make it live.');
    });

    row.appendChild(left);
    row.appendChild(del);
    return row;
  }

  function render() {
    renderDecks();
    list.textContent = '';

    var groups = doc.decks.map(function (d) {
      return { id: d.id, name: d.name, cards: doc.cards.filter(function (c) { return c.deckId === d.id; }) };
    });
    var loose = doc.cards.filter(function (c) {
      return !doc.decks.some(function (d) { return d.id === c.deckId; });
    });
    if (loose.length) groups.push({ id: '', name: 'Unfiled', cards: loose });

    groups.forEach(function (group) {
      var h = document.createElement('h2');
      h.textContent = group.name + ' · ' + group.cards.length;
      list.appendChild(h);
      if (!group.cards.length) {
        var p = document.createElement('div');
        p.className = 'empty';
        p.textContent = 'No cards in this deck yet.';
        list.appendChild(p);
        return;
      }
      group.cards.forEach(function (card) { list.appendChild(cardRow(card)); });
    });

    countEl.textContent = doc.cards.length + ' card' + (doc.cards.length === 1 ? '' : 's') + ' in ' + doc.decks.length + ' deck' + (doc.decks.length === 1 ? '' : 's');
    dirtyEl.textContent = dirty ? 'Unpublished changes — draft saved in this browser' : 'All changes published';
    publishBtn.disabled = publishing;
  }

  deckSel.addEventListener('change', function () {
    newWrap.hidden = deckSel.value !== '__new';
    if (deckSel.value === '__new') newDeck.focus();
  });

  document.getElementById('add').addEventListener('submit', function (e) {
    e.preventDefault();
    var deckId = deckSel.value;
    if (deckId === '__new') {
      var name = (newDeck.value || '').trim();
      if (!name) { setStatus('Name the new deck first.', 'err'); newDeck.focus(); return; }
      deckId = newId('deck-');
      doc.decks.push({ id: deckId, name: name });
      newDeck.value = '';
    }
    var front = toHtml(fFront.value);
    var back = toHtml(fBack.value);
    if (!front || !back) { setStatus('A card needs both a front and a back.', 'err'); return; }
    doc.cards.push({
      id: newId('fc-'),
      deckId: deckId,
      topic: (fTopic.value || '').trim(),
      day: (fDay.value || '').trim(),
      front: front,
      back: back,
    });
    dirty = true;
    fFront.value = '';
    fBack.value = '';
    // A batch of cards usually shares one topic/day, so those two fields are
    // kept unless the toggle is switched off. Front and back always clear.
    if (!fKeep.checked) {
      fTopic.value = '';
      fDay.value = '';
    }
    fFront.focus();
    saveDraft();
    render();
    setStatus('Card added. Publish to make it live.');
  });

  publishBtn.addEventListener('click', publish);

  async function publish() {
    if (publishing) return;
    publishing = true;
    render();
    setStatus('Publishing…');
    try {
      var res = await fetch('/teacher/api/flashcards-publish', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ doc: doc, baseRev: rev }),
      });
      if (res.status === 401) { location.href = '/teacher'; return; }
      if (res.status === 409) {
        // The draft is newer than what is live, so it is kept rather than
        // discarded. Adopting the server's revision means the next click is
        // made against current data, and the user decides whether to overwrite.
        var clash = null;
        try { clash = await res.json(); } catch (err) {}
        if (clash && typeof clash.rev === 'string' && clash.rev) rev = clash.rev;
        saveDraft();
        setStatus('Someone else published first. Your draft is kept — publish again to put your version live, or reload to discard it.', 'err');
        return;
      }
      if (!res.ok) {
        var msg = 'Publish failed (' + res.status + ')';
        try {
          var bad = await res.json();
          msg = 'Publish failed: ' + (bad.error || ((bad.errors || [])[0] || res.status));
        } catch (err) {}
        setStatus(msg, 'err');
        return;
      }
      var ok = await res.json();
      rev = ok.rev || rev;
      if (ok.doc) doc = ok.doc;
      dirty = false;
      clearDraft();
      render();
      setStatus('Published. ' + doc.cards.length + ' card' + (doc.cards.length === 1 ? '' : 's') + ' live.', 'ok');
    } catch (err) {
      setStatus('Publish failed: ' + err.message, 'err');
    } finally {
      publishing = false;
      render();
    }
  }

  window.addEventListener('beforeunload', function (e) {
    if (!dirty) return;
    e.preventDefault();
    e.returnValue = '';
  });

  // Restore an unpublished draft from this browser. A draft identical to what
  // the server already serves is not a draft at all, so it is dropped instead
  // of marking the editor dirty on every visit.
  var draft = readDraft();
  if (draft) {
    if (JSON.stringify(draft.doc) === JSON.stringify(doc)) {
      clearDraft();
    } else {
      doc = draft.doc;
      doc.version = 1;
      if (typeof draft.rev === 'string' && draft.rev) rev = draft.rev;
      dirty = true;
      restored = true;
    }
  }

  render();
  if (restored) setStatus('Restored the unpublished draft saved in this browser. Publish to make it live.');
})();
</script>
</body></html>`;
}
