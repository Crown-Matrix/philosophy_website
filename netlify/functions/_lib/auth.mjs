export const COOKIE_NAME = "p23_pat";
const API = "https://api.netlify.com/api/v1";
const VERIFY_URL = `${API}/user`;
const TTL_MS = 5 * 60 * 1000;
const CACHE_MAX = 200;
// Netlify sets SITE_ID for every Function; without it there is no site to
// authorise against, so sign-in fails closed instead of trusting any token.
const SITE_ID = process.env.SITE_ID || "";

// token -> { ok, user, at }. Per lambda instance: avoids re-verifying on every
// request while still re-checking a revoked token within five minutes.
const cache = new Map();

export function readCookie(req) {
  const header = req.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== COOKIE_NAME) continue;
    try {
      return decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      return "";
    }
  }
  return "";
}

// A live token is not enough on its own: Netlify PATs are account-wide and
// belong to whoever created them, so checking only that the token works would
// let any Netlify account holder publish to this course. Requiring that the
// token can read *this* site ties a session to an account that can actually
// administer it.
async function canAdministerSite(token) {
  if (!SITE_ID) return false;
  try {
    const res = await fetch(`${API}/sites/${SITE_ID}`, {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    });
    return res.ok;
  } catch {
    // null means "could not tell", which must not be cached as a rejection.
    return null;
  }
}

export async function verifyToken(token) {
  if (!token || token.length < 16 || token.length > 200) return null;
  const hit = cache.get(token);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.ok ? hit.user : null;

  let user = null;
  let cacheable = true;
  try {
    const res = await fetch(VERIFY_URL, {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    });
    if (res.ok) {
      const allowed = await canAdministerSite(token);
      if (allowed === null) cacheable = false;
      else if (allowed) {
        const body = await res.json();
        user = { id: body.id || "", email: body.email || "", name: body.full_name || "" };
      }
    } else if (res.status >= 500 || res.status === 429) {
      // A Netlify hiccup is not a rejected token; do not lock the user out.
      cacheable = false;
    }
  } catch {
    return null;
  }
  if (cacheable) {
    // Bounded so a long-lived instance cannot accumulate tokens forever.
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(token, { ok: !!user, user, at: Date.now() });
  }
  return user;
}

// Session cookie: no Max-Age or Expires, so the browser discards it when the
// session ends. Path is /teacher so it is never sent to the student page.
export function sessionCookie(token) {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/teacher; HttpOnly; Secure; SameSite=Strict`;
}

export function clearCookie() {
  return `${COOKIE_NAME}=; Path=/teacher; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

export async function currentUser(req) {
  return verifyToken(readCookie(req));
}

export function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
}
