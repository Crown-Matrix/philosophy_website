export const COOKIE_NAME = "p23_pat";
const VERIFY_URL = "https://api.netlify.com/api/v1/user";
const TTL_MS = 5 * 60 * 1000;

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

// Netlify PATs have no scopes and no per-site restriction; the only thing that
// can be done with one is check that it is live.
export async function verifyToken(token) {
  if (!token || token.length < 16 || token.length > 200) return null;
  const hit = cache.get(token);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.ok ? hit.user : null;

  let user = null;
  try {
    const res = await fetch(VERIFY_URL, {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    });
    if (res.ok) {
      const body = await res.json();
      user = { id: body.id || "", email: body.email || "", name: body.full_name || "" };
    }
  } catch {
    return null;
  }
  cache.set(token, { ok: !!user, user, at: Date.now() });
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
