import test from "node:test";
import assert from "node:assert/strict";
import { readWorkspaceLocation, workspaceHash } from "../lib/workspace-location.ts";
import { draftParagraphs, reorderDraft } from "../lib/writing-order.ts";

test("room links round-trip for all five study rooms and reject unknown rooms", () => {
  for (const room of ["reading", "listening", "writing", "speaking", "vocabulary"]) {
    assert.deepEqual(readWorkspaceLocation(workspaceHash({ view: "today", room })), { view: "today", room });
  }
  assert.deepEqual(readWorkspaceLocation("#today?room=other"), { view: "today" });
  assert.deepEqual(readWorkspaceLocation("#unknown?room=reading"), { view: "today" });
});

test("paragraph ordering preserves line breaks and exact separators", () => {
  const body = "One\r\ncontinued\r\n \r\nTwo\r\n\r\nThree";
  assert.deepEqual(draftParagraphs(body), ["One\r\ncontinued", "Two", "Three"]);
  assert.equal(reorderDraft(body, [2, 0, 1]), "Three\r\n \r\nOne\r\ncontinued\r\n\r\nTwo");
});

test("an incomplete or duplicate order preserves the original draft", () => {
  const body = "One\n\nTwo";
  for (const order of [[0], [1, 1], [-1, 0], [0, 2], [0, 1.5]]) assert.equal(reorderDraft(body, order), body);
});
