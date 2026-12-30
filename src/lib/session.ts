import "server-only";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db, citizens, officers } from "@/db";
import { SESSION_TTL_SECONDS, sessionSecret, signSession, verifySession, type Session } from "./session-token";

// Mock auth: "Login with DigiLocker (demo)" / officer login sets a signed cookie.
export type { Session };

const COOKIE = "ss_session";

export async function getSession(): Promise<Session | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  // Read the secret even without a cookie, so a deployment that lacks it fails on the first request.
  const secret = sessionSecret();
  return raw ? verifySession(raw, secret) : null;
}

export async function setSession(s: Session | null) {
  const jar = await cookies();
  if (!s) jar.delete(COOKIE);
  else
    jar.set(COOKIE, signSession(s, sessionSecret()), {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: SESSION_TTL_SECONDS,
    });
}

export async function currentCitizen() {
  const s = await getSession();
  if (!s || s.role !== "citizen") return null;
  const [c] = await db.select().from(citizens).where(eq(citizens.id, s.id));
  return c ?? null;
}

export async function currentOfficer() {
  const s = await getSession();
  if (!s || s.role === "citizen") return null;
  const [o] = await db.select().from(officers).where(eq(officers.id, s.id));
  return o ?? null;
}
