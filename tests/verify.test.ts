import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getService, type DocType } from "@/lib/services";
import { aggregate, verifyDocument } from "@/lib/verify";

// Everything here is the real pipeline (ai.ts + verify.ts). Only the NVIDIA HTTP API and the database are stubbed.
const { cached, insert } = vi.hoisted(() => ({ cached: vi.fn(), insert: vi.fn() }));
vi.mock("@/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: cached }) }),
    insert: () => ({ values: (v: unknown) => ({ onConflictDoUpdate: async () => insert(v) }) }),
  },
  ocrCache: {},
}));

type Check = { field: string; found: string | null; evidence?: string | null; status: string };
let reply: { detected_type: string; extracted: Record<string, string | null>; checks: Check[] };
let ocrReads: string[];

const json = (message: unknown) => new Response(JSON.stringify({ choices: [{ message }] }));
const fetchStub = vi.fn(async (_url: string, init: { body: string }) => {
  if (JSON.parse(init.body).model !== "nvidia/nemotron-parse")
    return json({ content: JSON.stringify({ ...reply, checks: reply.checks.map((c) => ({ confidence: 0.9, reason: "model reason", ...c })) }) });
  const text = ocrReads.shift()!;
  return json({ tool_calls: [{ function: { arguments: JSON.stringify([{ text, type: "Text", bbox: {} }]) } }] });
});

beforeEach(() => {
  vi.stubGlobal("fetch", fetchStub);
  vi.stubEnv("NVIDIA_API_KEY", "test-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  cached.mockReset().mockResolvedValue([]);
  insert.mockReset();
  fetchStub.mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const AADHAAR = "Government of India\nरमेश कुमार साहू\nRamesh Kumar Sahu\nDOB: 12/03/1985\nXXXX XXXX 4821";
const FORM = { name: "Ramesh Kumar Sahu", dob: "1985-03-12" };

function model(name: Partial<Check>, dob: Partial<Check>, extractedDob: string | null = "1985-03-12") {
  reply = {
    detected_type: "aadhaar",
    extracted: { dob: extractedDob },
    checks: [
      { field: "name", found: "Ramesh Kumar Sahu", evidence: "Ramesh Kumar Sahu", status: "match", ...name },
      { field: "dob", found: "1985-03-12", evidence: "DOB: 12/03/1985", status: "match", ...dob },
    ],
  };
}

async function verify({ ocr = AADHAAR, form = FORM as Record<string, string>, type = "aadhaar" as DocType } = {}) {
  const requirement = getService("income-certificate")!.documents.find((d) => d.type === type)!;
  const r = await verifyDocument({ image: "data:image/jpeg;base64,x", sha256: "s", expectedType: type, requirement, form, clientOcrText: ocr });
  return { ...r, byField: Object.fromEntries(r.checks.map((c) => [c.field, c])) };
}

describe("match", () => {
  it("passes a document that agrees with the form", async () => {
    model({}, {});
    const r = await verify();
    expect([r.byField.name.status, r.byField.dob.status, r.typeMatches]).toEqual(["match", "match", true]);
    expect(aggregate(r.checks, 0).verdict).toBe("clear");
  });

  it("accepts a name printed only in Hindi and transliterated by the model", async () => {
    model({ evidence: "रमेश कुमार साहू" }, {});
    const r = await verify({ ocr: "भारत सरकार\nरमेश कुमार साहू\nजन्म तिथि: १२/०३/१९८५" });
    expect([r.byField.name.status, r.byField.dob.status]).toEqual(["match", "match"]);
  });
});

describe("mismatch", () => {
  it("keeps a different surname as a mismatch", async () => {
    model({ found: "Sunita Markam", evidence: "Sunita Markam", status: "mismatch" }, {});
    const r = await verify({ ocr: "Sunita Markam\nDOB: 12/03/1985", form: { ...FORM, name: "Sunita Dhruw" } });
    expect(r.byField.name.status).toBe("mismatch");
    expect(aggregate(r.checks, 0).verdict).toBe("mismatch");
  });

  it("decides the date of birth in code, not by the model's verdict", async () => {
    model({}, { status: "match" });
    const r = await verify({ form: { ...FORM, dob: "1986-03-12" } });
    expect(r.byField.dob).toMatchObject({ status: "mismatch", found: "1985-03-12" });
  });

  it("softens a one-letter OCR slip to partial", async () => {
    model({ found: "Sinhawa", evidence: "Sinhawa", status: "mismatch" }, {});
    const r = await verify({ ocr: `${AADHAAR}\nSinhawa`, form: { ...FORM, name: "Sihawa" } });
    expect(r.byField.name.status).toBe("partial");
  });

  it("reports a different document type", async () => {
    model({}, {});
    reply.detected_type = "ration_card";
    expect((await verify()).typeMatches).toBe(false);
  });
});

describe("missing", () => {
  it("treats a check the model did not answer as missing", async () => {
    model({}, {});
    reply.checks = [];
    reply.extracted = {};
    const r = await verify();
    expect(r.checks.map((c) => c.status)).toEqual(["missing", "missing"]);
    expect(aggregate(r.checks, 0).verdict).toBe("review");
  });

  it("never matches against an empty form value", async () => {
    model({}, {});
    const r = await verify({ form: { name: "", dob: "" } });
    expect(r.checks.map((c) => c.status)).toEqual(["missing", "missing"]);
  });

  it("treats a status the model made up as missing, so the score stays a number", async () => {
    model({ status: "Matched" }, {});
    const r = await verify();
    expect(r.byField.name.status).toBe("missing");
    expect(aggregate(r.checks, 0).score).not.toBeNaN();
  });

  it.each([
    ["no date at all", null, null],
    ["a date it could not parse", "12 March 1985", "12 March"],
  ])("does not let a date of birth match when the model gives %s", async (_, extracted, found) => {
    model({}, { found, evidence: null, status: "match" }, extracted);
    expect((await verify()).byField.dob.status).toBe("missing");
  });
});

describe("misread", () => {
  const BLANK = "भारत सरकार\nGovernment of India (SPECIMEN)\nXXXX XXXX 5596\nPHOTO";

  it("does not let the model echo the form back", async () => {
    model({ evidence: "Ramesh Kumar Sahu" }, {});
    const r = await verify({ ocr: BLANK });
    expect(r.checks.map((c) => c.status)).toEqual(["missing", "missing"]);
  });

  it("does not accept an echoed name backed by an unrelated quote", async () => {
    model({ evidence: "Government of India" }, {});
    expect((await verify({ ocr: BLANK })).byField.name.status).toBe("missing");
  });

  it("rejects a date of birth that is not printed on the document", async () => {
    model({}, {});
    const r = await verify({ ocr: "Ramesh Kumar Sahu\nDOB: 12/08/1985" });
    expect(r.byField.dob).toMatchObject({ status: "missing", found: null });
  });

  it("keeps the OCR read that the other reads confirm, and caches the clean result", async () => {
    model({}, {});
    ocrReads = ["Rmsh Kmr Shu xqzt", AADHAAR, AADHAAR];
    const r = await verify({ ocr: "" });
    expect(r.ocrText).toBe(AADHAAR);
    expect(r.ocrEngine).toBe("nvidia/nemotron-parse");
    expect(insert).toHaveBeenCalledOnce();
  });

  it("does not cache a misread", async () => {
    model({}, {});
    ocrReads = [BLANK, BLANK, BLANK];
    await verify({ ocr: "" });
    expect(insert).not.toHaveBeenCalled();
  });
});
