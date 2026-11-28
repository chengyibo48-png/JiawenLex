import type { MockEntries } from "./mock-exam";
import { conflictCopies, localConflictIds, localDraftIds, readLocalDraft, type LocalDraft } from "./offline-drafts";

export type MockPendingDraft = { stage: number; version: number; answers: MockEntries; flags: string[] };
export type MockDeviceCopy = { id: string; updatedAt: string; edit: MockPendingDraft };

export function mockDraftSlot(runId: string, writerId?: string) {
  return "mock:" + runId + (writerId ? ":" + writerId : "");
}

export async function mockDeviceCopies(ownerId: string, runId: string, writerId: string): Promise<MockDeviceCopy[]> {
  const prefix = mockDraftSlot(runId);
  const ownSlot = mockDraftSlot(runId, writerId);
  const belongsToRun = (id: string) => id === prefix || id.startsWith(prefix + ":");
  const [pending, archived] = await Promise.allSettled([localDraftIds(ownerId), localConflictIds(ownerId)]);
  if (pending.status === "rejected" && archived.status === "rejected") throw pending.reason;
  const reads: Promise<(LocalDraft | null)[]>[] = [];
  if (pending.status === "fulfilled") for (const id of pending.value.filter(id => belongsToRun(id) && id !== ownSlot))
    reads.push(readLocalDraft(ownerId, id).then(value => [value]));
  if (archived.status === "fulfilled") for (const id of archived.value.filter(belongsToRun))
    reads.push(conflictCopies(ownerId, id));
  const copies = new Map<string, MockDeviceCopy>();
  for (const result of await Promise.allSettled(reads)) {
    if (result.status !== "fulfilled") continue;
    for (const draft of result.value) {
      if (!draft) continue;
      try {
        const edit = JSON.parse(draft.body) as MockPendingDraft;
        if (!edit || !Number.isInteger(edit.stage) || edit.stage < 0 || edit.stage > 3 ||
          !Number.isInteger(edit.version) || !edit.answers || Array.isArray(edit.answers) ||
          typeof edit.answers !== "object" || !Object.values(edit.answers).every(answer => typeof answer === "string") ||
          !Array.isArray(edit.flags) || !edit.flags.every(flag => typeof flag === "string")) continue;
        copies.set(draft.revision, { id: draft.revision, updatedAt: draft.updatedAt, edit });
      } catch { /* An unreadable copy must not prevent access to other copies. */ }
    }
  }
  return [...copies.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
}
