import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { z, ZodError } from "zod";

registerHooks({
  resolve(specifier, context, next) {
    try { return next(specifier, context); }
    catch (error) {
      if (specifier.startsWith("./") && context.parentURL?.includes("/lib/")) return next(specifier + ".ts", context);
      throw error;
    }
  },
});
const { advanceMock, changeMock, mockReceipt, mockScore, newMockRun } = await import("../lib/mock-exam.ts");
const { readWorkspaceLocation, workspaceHash } = await import("../lib/workspace-location.ts");
const first = {
  id: "a", revision: 3, prompt: "One", title: "One", passage: "",
  questions: [
    { id: "1", answers: ["answer"], verified: true, explanation: "private", reference_answers: ["private"] },
    { id: "2", answers: ["B", "D"], choices: ["A", "B", "C", "D"], answer_mode: "multi_choice", verified: true },
  ],
};
const paper = {
  id: "test", title: "Paper", kind: "academic", stages: [
    { key: "listening", seconds: 20, parts: [first] },
    { key: "reading", seconds: 60, parts: [{ ...first, id: "b" }] },
    { key: "writing", seconds: 60, parts: [{ ...first, id: "essay-1" }, { ...first, id: "essay-2" }] },
  ],
};

test("Elapsed deadlines advance every missed section and reject late edits", () => {
  const run = newMockRun("run", paper, 1000);
  const updated = changeMock(run, paper, { action: "sync", stage: 0, version: 1, answers: { "a:1": "late" } }, 82000);
  assert.equal(updated.stage, 2);
  assert.equal(updated.startedAt, 81000);
  assert.deepEqual(updated.answers, {});
  assert.equal(advanceMock(updated, paper, 141000).status, "completed");
});

test("Submitting a current section freezes its answers; both writing tasks save independently", () => {
  let run = newMockRun("run", paper, 1000);
  run = changeMock(run, paper, { action: "submit", version: 1, stage: 0, answers: { "a:1": "answer", "b:1": "ignored" }, flags: ["a:1", "b:1"] }, 2000);
  run = changeMock(run, paper, { action: "submit", version: 2, stage: 1, answers: { "a:1": "ignored", "b:1": "answer" } }, 3000);
  run = changeMock(run, paper, { action: "submit", version: 3, stage: 2, answers: { "essay-1:__response__": "Essay one", "essay-2:__response__": "Essay two" } }, 4000);
  assert.deepEqual(run.answers, { "a:1": "answer", "b:1": "answer", "essay-1:__response__": "Essay one", "essay-2:__response__": "Essay two" });
  assert.deepEqual(run.flags, ["a:1"]);
  assert.equal(run.status, "completed");
});

test("Only completed runs expose keys; scoring separates empty choices and incorrect answers", () => {
  const run = newMockRun("run", paper, 1000);
  const inProgress = mockReceipt(run, paper, 1000);
  assert.equal(inProgress.result, null);
  assert.deepEqual(inProgress.current.parts[0].questions[0].answers, []);
  assert.equal(inProgress.current.parts[0].questions[0].reference_answers, undefined);
  assert.deepEqual(mockScore(first, { "a:1": "incorrect", "a:2": "[]" }), { total: 2, correct: 0, wrong: 1, unanswered: 1 });
  assert.equal(mockScore(first, { "a:2": '["D","B"]' }).correct, 1);
});

test("Interrupting saves the current input and flags without unlocking any answer key", () => {
  const run = newMockRun("run", paper, 1000);
  const stopped = changeMock(run, paper, { action: "interrupt", stage: 0, version: 1, answers: {
    "a:1": "in progress", "b:1": "out of section",
  }, flags: ["a:1"] }, 9000);
  assert.equal(stopped.status, "interrupted");
  assert.deepEqual(stopped.answers, { "a:1": "in progress" });
  assert.deepEqual(stopped.flags, ["a:1"]);
  assert.equal(mockReceipt(stopped, paper, 9000).result, null);
  const expired = changeMock(run, paper, { action: "interrupt", stage: 0, version: 1, answers: { "a:1": "late" } }, 21000);
  assert.equal(expired.status, "interrupted");
  assert.deepEqual(expired.answers, {});
});

test("Listening cannot be submitted before its check window; a retry cannot close the next stage", () => {
  const fullPaper = { ...paper, stages: [{ ...paper.stages[0], seconds: 1920 }, ...paper.stages.slice(1)] };
  const run = newMockRun("run", fullPaper, 0);
  const command = { action: "submit", stage: 0, version: 1, mutationId: "early", answers: { "a:1": "answer" } };
  const early = changeMock(run, fullPaper, command, 1799999);
  assert.equal(early.stage, 0);
  assert.equal(early.answers["a:1"], "answer");
  const submit = { ...command, mutationId: "submit" };
  const next = changeMock(early, fullPaper, submit, 1800000);
  assert.equal(next.stage, 1);
  assert.equal(changeMock(next, fullPaper, submit, 1800001), next);
});

const runId = "00000000-0000-4000-8000-000000000001";
const editId = "00000000-0000-4000-8000-000000000002";
const ownerId = "00000000-0000-4000-8000-000000000003";
function compileRoute(path) {
  return stripTypeScriptTypes(readFileSync(new URL(path, import.meta.url), "utf8"))
    .replace(/^import \{ (.*?) \} from "(.*?)";/gm, (_, names, name) => `const { ${names} } = require("${name}");`)
    .replace(/export async function (GET|POST|PUT|PATCH)/g, (_, method) => `exports.${method} = async function ${method}`);
}
const route = compileRoute("../app/api/mock-exams/route.ts");

function apiFixture({ otherMember = false, race = false } = {}) {
  class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status; }
  }
  const row = { owner_id: ownerId, id: runId, version: 1, paper_snapshot: paper, purged_at: null,
    state: { ...newMockRun(runId, paper, 0), stage: 1, deadline: 60000 } };
  let rights = "approved";
  let calls = 0;
  const admin = { from(table) {
    const filters = [];
    let patch;
    const eq = (key, value) => row[key] === value;
    return {
      select() { return this; },
      eq(key, value) { filters.push(() => eq(key, value)); return this; },
      is(key, value) { return this.eq(key, value); },
      update(value) { patch = value; return this; },
      async maybeSingle() {
        if (table === "source_documents") return { data: { rights_review_status: rights } };
        if (table !== "mock_runs") throw new Error(`Unknown table: ${table}`);
        if (patch && race && !calls) {
          row.version++;
          row.state = { ...row.state, version: row.version, answers: { "b:1": "other device" } };
          calls++;
        }
        if (!filters.every(check => check())) return { data: null };
        if (patch) { Object.assign(row, patch); calls++; }
        return { data: structuredClone(row) };
      },
    };
  } };
  const exports = {};
  const modules = {
    "next/server": { NextResponse: Response }, zod: { z }, "@/lib/file-access": {},
    "@/lib/practice-sessions": {}, "@/lib/study": {},
    "@/lib/mock-exam": { advanceMock, changeMock, newMockRun, mockReceipt },
    "@/lib/micro-server": { availableMaterial: async () => ({ revision: 3, source_document_id: "source" }) },
    "@/lib/server-auth": { HttpError,
      requireUser: async () => ({ userId: otherMember ? editId : ownerId, profile: { track: "academic" }, admin }),
      apiError: error => Response.json({ error: error.message }, { status: error instanceof HttpError ? error.status : error instanceof ZodError ? 400 : 500 }),
    },
  };
  class TestDate extends Date { static now() { return 10000; } }
  runInNewContext(route, { exports, URL, Date: TestDate, require: name => modules[name] });
  return { row, revoke: () => { rights = "rejected"; }, patch: body => exports.PATCH(new Request("http://localhost/api/mock-exams", {
    method: "PATCH", body: JSON.stringify({ id: runId, mutationId: editId, version: 1, stage: 1, action: "sync", answers: { "b:1": "mine" }, ...body }),
  })) };
}

test("Mock API returns one authoritative receipt when the first submission response is lost", async () => {
  const fixture = apiFixture();
  const submit = await fixture.patch({ action: "submit" });
  assert.equal(submit.status, 200);
  assert.equal((await submit.json()).run.stage, 2);
  const retry = await fixture.patch({ action: "submit" });
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).run.version, 2);
  assert.equal(fixture.row.state.stage, 2);
});

test("Mock API isolates members and returns the winning save on a concurrent edit", async () => {
  const other = apiFixture({ otherMember: true });
  assert.equal((await other.patch()).status, 404);
  const fixture = apiFixture({ race: true });
  const response = await fixture.patch();
  assert.equal(response.status, 409);
  assert.deepEqual((await response.json()).run.answers, { "b:1": "other device" });
});

test("Mock API stops an exam when rights change and rejects the new save", async () => {
  const fixture = apiFixture();
  assert.equal((await fixture.patch()).status, 200);
  fixture.revoke();
  const response = await fixture.patch({ mutationId: runId, version: 2, answers: { "b:1": "after revocation" } });
  assert.equal(response.status, 200);
  const receipt = await response.json();
  assert.equal(receipt.unavailable, true);
  assert.equal(receipt.current, null);
  assert.equal(receipt.run.status, "interrupted");
  assert.deepEqual(receipt.run.answers, { "b:1": "mine" });
});

test("Recording upload validates media, checks ownership, and retries without reuploading", async () => {
  class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status; }
  }
  const saved = [];
  const uploads = [];
  let owner = editId;
  const admin = {
    from(table) {
      const filters = new Map();
      return {
        select() { return this; },
        eq(key, value) { filters.set(key, value); return this; },
        async maybeSingle() {
          if (table === "mock_runs") return { data: filters.get("owner_id") === ownerId
            ? { id: runId, status: "completed", state: { kind: "speaking" }, purged_at: null } : null };
          return { data: saved.find(clip => clip.stage === filters.get("stage")) };
        },
        async insert(value) { saved.push(value); return {}; },
      };
    },
    storage: { from: () => ({ async upload(path, bytes) { uploads.push({ path, bytes }); return {}; } }) },
  };
  const exports = {};
  const modules = {
    "next/server": { NextResponse: Response }, zod: { z }, "@/lib/storage-path": {},
    "@/lib/server-auth": { HttpError, requireUser: async () => ({ userId: owner, admin }),
      apiError: error => Response.json({ error: error.message }, { status: error instanceof HttpError ? error.status : 500 }),
    },
  };
  runInNewContext(compileRoute("../app/api/mock-exams/recordings/route.ts"),
    { exports, URL, Buffer, crypto, require: name => modules[name] });
  const upload = bytes => exports.POST(new Request(`http://localhost/api/mock-exams/recordings?id=${runId}&stage=0`, {
    method: "POST", headers: { "Content-Type": "audio/webm" }, body: bytes,
  }));
  const encoded = Buffer.from("1a45dfa301000000ffffffff", "hex");
  assert.equal((await upload(encoded)).status, 404);
  owner = ownerId;
  assert.equal((await upload(Buffer.from("invalid-media"))).status, 400);
  assert.equal((await upload(encoded)).status, 200);
  assert.equal((await upload(encoded)).status, 200);
  assert.equal(uploads.length, 1);
  assert.match(uploads[0].path, new RegExp(`^${ownerId}/[a-f0-9-]+\\.webm$`));
  assert.deepEqual(uploads[0].bytes, encoded);
});

test("Stable workspace links restore an authorized lookup by ID without answer data", () => {
  const location = { view: "practice", area: "micro", unit: "material:abc", topic: "same / topic" };
  const restored = readWorkspaceLocation(workspaceHash(location));
  assert.equal(restored.unit, location.unit);
  assert.equal(restored.topic, location.topic);
  assert.deepEqual(readWorkspaceLocation("#unknown?attempt=x"), { view: "today" });
  const mock = readWorkspaceLocation("#practice?area=mock&mock=abc&answers=private");
  assert.equal(mock.mock, "abc");
  assert.equal(mock.answers, undefined);
});
