import { json, sessionCookie, clearCookie, verifyToken } from "./_lib/auth.mjs";

// POST /teacher/api/session  { token }
// The PAT is verified against Netlify before the cookie is set, so an invalid
// token never becomes a session. The cookie is HttpOnly and session-scoped: the
// page's JavaScript cannot read it, and it dies with the browser.
export default async (req) => {
  if (req.method === "DELETE") {
    return json(200, { ok: true }, { "set-cookie": clearCookie() });
  }
  if (req.method !== "POST") {
    return json(405, { error: "method not allowed" }, { allow: "POST, DELETE" });
  }

  let token = "";
  try {
    const body = await req.json();
    token = typeof body?.token === "string" ? body.token.trim() : "";
  } catch {
    return json(400, { error: "invalid JSON body" });
  }

  if (!token) return json(400, { error: "token is required" });
  if (!/^[A-Za-z0-9_.~+/=-]{16,200}$/.test(token)) {
    return json(400, { error: "that does not look like a Netlify token" });
  }

  const user = await verifyToken(token);
  if (!user) return json(401, { error: "Netlify rejected that token" });

  return json(200, { ok: true, user: { name: user.name, email: user.email } }, {
    "set-cookie": sessionCookie(token),
  });
};
