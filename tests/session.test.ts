import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_TTL_SECONDS, signSession, verifySession } from "@/lib/session-token";
import { currentCitizen, currentOfficer, getSession, setSession } from "@/lib/session";

const { jar, set, select } = vi.hoisted(() => {
  const jar = new Map<string, string>();
  return { jar, set: vi.fn((name: string, value: string) => void jar.set(name, value)), select: vi.fn() };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set,
    delete: (name: string) => jar.delete(name),
  }),
}));
vi.mock("@/db", () => ({
  db: { select: () => ({ from: () => ({ where: select }) }) },
  citizens: {},
  officers: {},
}));

const SECRET = "test-secret-".repeat(4);
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");

beforeEach(() => {
  jar.clear();
  set.mockClear();
  select.mockReset().mockResolvedValue([{ id: 1 }]);
  vi.stubEnv("SESSION_SECRET", SECRET);
});
afterEach(() => vi.unstubAllEnvs());

describe("session cookie", () => {
  it("accepts a valid cookie", async () => {
    await setSession({ role: "tehsildar", id: 2 });
    expect(await getSession()).toEqual({ role: "tehsildar", id: 2 });
    expect(await currentOfficer()).toEqual({ id: 1 });
  });

  it.each([
    ["the old unsigned JSON", JSON.stringify({ role: "admin", id: 1 })],
    ["an unsigned payload", b64({ role: "admin", id: 1, exp: 4102444800 })],
    ["a payload signed with another secret", signSession({ role: "admin", id: 1 }, "x".repeat(32))],
    ["garbage", "not.a.token"],
  ])("rejects a forged role: %s", async (_, cookie) => {
    jar.set("ss_session", cookie);
    expect(await getSession()).toBeNull();
    expect(await currentOfficer()).toBeNull();
    expect(await currentCitizen()).toBeNull();
    expect(select).not.toHaveBeenCalled();
  });

  it("rejects a tampered payload or signature", () => {
    const token = signSession({ role: "citizen", id: 1 }, SECRET);
    const [payload, signature] = token.split(".");
    const body = JSON.parse(Buffer.from(payload, "base64url").toString());
    expect(verifySession(`${b64({ ...body, role: "admin" })}.${signature}`, SECRET)).toBeNull();
    expect(verifySession(`${b64({ ...body, id: 3 })}.${signature}`, SECRET)).toBeNull();
    const flipped = (signature[0] === "A" ? "B" : "A") + signature.slice(1);
    expect(verifySession(`${payload}.${flipped}`, SECRET)).toBeNull();
    expect(verifySession(`${token}.extra`, SECRET)).toBeNull();
    expect(verifySession(`${payload}.`, SECRET)).toBeNull();
  });

  it("rejects an expired cookie", async () => {
    const issued = Date.now() - SESSION_TTL_SECONDS * 1000 - 1000;
    jar.set("ss_session", signSession({ role: "admin", id: 1 }, SECRET, issued));
    expect(await getSession()).toBeNull();
    // the same cookie was good while it lasted
    expect(verifySession(jar.get("ss_session")!, SECRET, issued + 1000)).toEqual({ role: "admin", id: 1 });
  });

  it("sets httpOnly, sameSite, expiry, and secure in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await setSession({ role: "citizen", id: 1 });
    expect(set.mock.lastCall).toEqual([
      "ss_session",
      expect.any(String),
      { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: SESSION_TTL_SECONDS },
    ]);
  });

  it.each(["", "too-short"])("fails clearly when the secret is %j", async (secret) => {
    vi.stubEnv("SESSION_SECRET", secret);
    await expect(getSession()).rejects.toThrow("SESSION_SECRET");
    await expect(setSession({ role: "citizen", id: 1 })).rejects.toThrow("SESSION_SECRET");
    expect(jar.size).toBe(0);
  });
});
