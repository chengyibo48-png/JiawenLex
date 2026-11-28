import type { SupabaseClient } from "@supabase/supabase-js";
import {
  clearLocalDraft,
  localDraftIds,
  readLocalDraft,
} from "./offline-drafts";

const running = new Set<string>();
export async function syncPendingDrafts(
  client: SupabaseClient,
  userId: string,
  activeMaterial: () => string | null,
): Promise<boolean> {
  if (running.has(userId) || !navigator.onLine) return false;
  running.add(userId);
  let changed = false;
  try {
    const { data } = await client.auth.getSession();
    if (!data.session || data.session.user.id !== userId) return false;
    for (const id of await localDraftIds(userId)) {
      if (id.startsWith("practice:") || id.startsWith("mock:") || id === activeMaterial()) continue;
      const draft = await readLocalDraft(userId, id);
      // Legacy drafts have no trustworthy base version: restore them through the conflict UI.
      if (!draft || draft.version === null || id === activeMaterial()) continue;
      const response = await fetch(
        id.startsWith("micro:") ? "/api/micro-sessions" : "/api/drafts",
        {
          method: "PUT",
          signal: AbortSignal.timeout(10000),
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${data.session.access_token}`,
          },
          body: JSON.stringify({
            materialId: id,
            body: draft.body,
            version: draft.version,
            materialRevision: draft.materialRevision,
            ...(id.startsWith("micro:") ? {} : { studyTaskId: draft.studyTaskId }),
          }),
        },
      );
      if (response.ok) {
        await clearLocalDraft(userId, id, draft.revision);
        changed = true;
      }
      // Conflicts remain encrypted locally; other requests can still be synchronized.
      if (response.status === 401 || response.status === 403) break;
    }
  } catch {
    /* Leave all failed drafts locally for a later retry. */
  } finally {
    running.delete(userId);
  }
  return changed;
}
