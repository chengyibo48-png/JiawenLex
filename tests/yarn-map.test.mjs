import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readWorkspaceLocation, workspaceHash } from "../lib/workspace-location.ts";
import { anchors, folioCardPoint, folioPocket, sceneProgress, sceneTime, transfer, yarnCurves, zoomFolio } from "../components/yarn-shapes.ts";

const hooks = registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.endsWith("/lib/yarn-week.ts") && ["./learning-flow", "./study"].includes(specifier)) {
    return next(`${specifier}.ts`, context);
  }
  return next(specifier, context);
} });
const { studyRouteFocus, yarnWeek } = await import("../lib/yarn-week.ts");
hooks.deregister();

test("yarn positions round-trip and older town-room links remain direct", () => {
  for (const location of [
    { view: "today" }, { view: "today", stage: "cap" }, { view: "today", stage: "garden", node: "2026-12-01.reading" },
    { view: "today", stage: "garden", node: "vocabulary" }, { view: "today", map: "town" }, { view: "today", room: "speaking" },
  ]) assert.deepEqual(readWorkspaceLocation(workspaceHash(location)), location);
  assert.deepEqual(readWorkspaceLocation("#today?room=speaking&stage=garden"), { view: "today", room: "speaking" });
  assert.deepEqual(readWorkspaceLocation("#today?stage=garden&node=not-a-day"), { view: "today", stage: "garden" });
  assert.deepEqual(readWorkspaceLocation("#today?stage=ball&node=vocabulary"), { view: "today" });
  for (const location of [
    { view: "today", stage: "cap", week: "2026-11-23", subject: "reading" },
    { view: "today", room: "reading", origin: "garden", week: "2026-11-23", node: "2026-11-25.reading" },
  ]) assert.deepEqual(readWorkspaceLocation(workspaceHash(location)), location);
});

test("weekly nodes use account-day boundaries, keep archives and isolate owners", () => {
  const attempt = (id, submitted_at, overrides = {}) => ({ id, owner_id: "owner", skill: "reading", duration_seconds: 68, submitted_at, ...overrides });
  const task = (id, planned_date, status, overrides = {}) => ({ id, owner_id: "owner", skill: "reading", planned_date, status, ...overrides });
  const result = yarnWeek({ profile: { id: "owner", timezone: "Asia/Shanghai" },
    tasks: [task("todo", "2026-11-30", "todo"), task("done", "2026-12-02", "done"), task("skip", "2026-12-03", "skipped"),
      task("other", "2026-12-01", "done", { owner_id: "someone-else" })],
    attempts: [attempt("prior", "2026-11-29T15:59:59Z"), attempt("boundary", "2026-11-29T16:00:00Z"),
      attempt("archive", "2026-11-30T16:00:00Z", { purged_at: "2026-12-01" }), attempt("future", "2026-12-02T16:00:00Z"),
      attempt("other", "2026-12-01T01:00:00Z", { owner_id: "someone-else" })],
    spellingSessions: [{ owner_id: "owner", created_at: "2026-11-29T16:00:00Z" }, { owner_id: "other", created_at: "2026-11-30T16:00:00Z" },
      { owner_id: "owner", created_at: "2026-12-02T16:00:00Z" }],
  }, "2026-11-30", "2026-12-02");
  assert.equal(result.nodes.length, 28);
  const reading = result.nodes.filter(node => node.skill === "reading");
  assert.deepEqual(reading.slice(0, 4).map(node => node.status), ["submitted", "submitted", "done", "future"]);
  assert.equal(reading[0].tasks[0].id, "todo");
  assert.equal(reading[0].pending, 1);
  assert.equal(reading[0].attempts[0].id, "boundary");
  assert.equal(reading[1].attempts[0].purged_at, "2026-12-01");
  assert.deepEqual([result.spelling, result.submitted, result.minutes, result.completed], [1, 2, 3, 1]);
  assert.deepEqual(result.previous, { submitted: 0, minutes: 0, start: "2026-11-23", end: "2026-11-25" });
  const readingSummary = result.subjects.find(subject => subject.skill === "reading");
  assert.equal(readingSummary.activeDays, 2);
  assert.equal(readingSummary.activityMask, 0b0000011);
  assert.equal(readingSummary.attempts[0].id, "archive");
  assert.equal(readingSummary.nextTask.id, "todo");
});

test("a partial week compares only the same elapsed weekdays and keeps the exact prior day", () => {
  const attempt = (id, date) => ({ id, skill: "listening", owner_id: "u", duration_seconds: 120, submitted_at: `${date}T12:00:00Z` });
  const result = yarnWeek({ profile: { id: "u", timezone: "UTC" }, tasks: [],
    attempts: [attempt("eligible", "2026-11-24"), attempt("too late for comparison", "2026-11-25")] }, "2026-11-30", "2026-12-01");
  assert.deepEqual([result.previous.submitted, result.previous.minutes], [1, 2]);
  assert.equal(result.subjects[0].priorMask, 2);
  assert.equal(result.subjects[0].activityMask, 0);
});

test("the suggested route uses the actual date and week of a backlog task", () => {
  assert.deepEqual(studyRouteFocus("2026-12-01", { planned_date: "2026-11-22", skill: "reading" }),
    { node: "2026-11-22.reading", week: "2026-11-16" });
  assert.deepEqual(studyRouteFocus("2026-12-01", { planned_date: "2026-02-31", skill: "speaking" }, "writing"),
    { node: "2026-12-01.writing", week: "2026-11-30" });
  assert.deepEqual(studyRouteFocus("2026-12-01", undefined, undefined, 6), { node: "vocabulary", week: "2026-11-30" });
});

test("every strand has the same topology at all phases and phase time can reverse in place", () => {
  assert.equal(yarnCurves.length, 28);
  for (const curve of yarnCurves) {
    assert.equal(curve.length, 3);
    assert.equal(new Set(curve.map(path => path.length)).size, 1);
  }
  for (const p of [0, .148, 1, 1.24, 2]) assert.ok(Math.abs(sceneProgress(sceneTime(p)) - p) < 1e-9);
  for (const i of [0, 12, 27]) assert.deepEqual([transfer(i, 0), transfer(i, 1), transfer(i, 2)], [[0,0], [1,0], [1,1]]);
});

test("the same folio card lifts out of the cover and settles on its own date column", () => {
  for (const index of [0, 8, 27, 28]) {
    const [x, , z] = anchors[index];
    assert.deepEqual(folioCardPoint(index, 0), folioPocket);
    assert.ok(folioCardPoint(index, .54)[1] > folioPocket[1]);
    const [landingX, landingY, landingZ] = folioCardPoint(index, 1);
    assert.ok(Math.abs(landingX - x) + Math.abs(landingZ - z) < 1e-9);
    assert.ok(Math.abs(landingY - .206) < 1e-9);
    assert.equal(folioCardPoint(index, 2)[2], z - .225);
  }
});

test("anchored zoom preserves the selected ground point while the pinch midpoint moves", () => {
  const pose = { zoom: 1.4, yaw: .34, pitch: .68, offsetX: .2, offsetZ: -.25 };
  const before = [82, -43], after = [98, -36], units = .012;
  const next = zoomFolio(pose, 1.9, units, before, after, 10);
  const point = (state, [x, y], scale) => [
    state.offsetX + scale*(x*Math.cos(state.yaw) + y/Math.sin(state.pitch)*Math.sin(state.yaw)),
    state.offsetZ + scale*(-x*Math.sin(state.yaw) + y/Math.sin(state.pitch)*Math.cos(state.yaw)),
  ];
  const a = point(pose, before, units), b = point(next, after, units * pose.zoom / next.zoom);
  assert.ok(Math.hypot(a[0]-b[0], a[1]-b[1]) < 1e-9);
});
