import { createHmac, timingSafeEqual } from "node:crypto";

// Signed session token: base64url(JSON payload) "." base64url(HMAC-SHA256 of that payload).
// The payload is readable by the browser but cannot be changed without the server's secret.

export type Session =
  | { role: "citizen"; id: number }
  | { role: "patwari" | "tehsildar" | "admin"; id: number };

export const SESSION_TTL_SECONDS = 60 * 60 * 24;

const ROLES: readonly string[] = ["citizen", "patwari", "tehsildar", "admin"];

export function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32)
    throw new Error("SESSION_SECRET is missing or shorter than 32 characters. Generate one with: openssl rand -hex 32");
  return secret;
}

const hmac = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest("base64url");

export function signSession(s: Session, secret: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ role: s.role, id: s.id, exp })).toString("base64url");
  return `${payload}.${hmac(payload, secret)}`;
}

/** The session inside a token, or null if it is unsigned, altered, expired or malformed. */
export function verifySession(token: string, secret: string, now = Date.now()): Session | null {
  const [payload, signature, ...rest] = token.split(".");
  if (!payload || !signature || rest.length) return null;
  const expected = Buffer.from(hmac(payload, secret));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const { role, id, exp } = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (!ROLES.includes(role) || !Number.isInteger(id) || !Number.isInteger(exp) || exp * 1000 <= now) return null;
    return { role, id } as Session;
  } catch {
    return null;
  }
}
