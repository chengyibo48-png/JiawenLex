import { hasLearningActivity } from "./learning-flow";
import { practiceMaterials, type PracticeSession } from "./practice-sessions";
import type { Material, WorkspaceData, WritingDraft } from "./types";

export function pendingPracticeTask(data: WorkspaceData, material: Material, id?: string | null) {
  return data.tasks.find(task => task.id === id && task.owner_id === data.profile.id &&
    task.status === "todo" && task.skill === material.skill && !task.review_attempt_id && !task.question_id &&
    (!task.material_id || task.material_id === material.id));
}

export function learningResumes(data: WorkspaceData, sessions: PracticeSession[]) {
  if (data.profile.track !== "academic") return [];
  const materials = new Map(practiceMaterials(data).map(material => [material.id, material]));
  const result: {
    material: Material;
    task?: WorkspaceData["tasks"][number];
    updatedAt: string;
    session?: PracticeSession;
    draft?: WritingDraft;
    local?: boolean;
  }[] = [];
  for (const session of sessions) {
    const material = materials.get(session.material_id);
    if (material && session.owner_id === data.profile.id && hasLearningActivity(session)) result.push({
      material, task: pendingPracticeTask(data, material, session.state.studyTaskId), session, updatedAt: session.updated_at,
    });
  }
  const cloud = new Map(data.drafts.filter(draft => draft.owner_id === data.profile.id).map(draft => [draft.material_id, draft]));
  const locals = new Map((data.localWritingDrafts ?? []).filter(draft => draft.owner_id === data.profile.id).map(draft => [draft.material_id, draft]));
  for (const [id, draft] of new Map([...cloud, ...locals])) {
    const material = materials.get(id);
    const remote = cloud.get(id);
    const local = locals.get(id);
    const same = local && remote && local.body === remote.body &&
      (local.study_task_id === undefined ? remote.study_task_id : local.study_task_id) === remote.study_task_id &&
      (local.material_revision ?? remote.material_revision) === remote.material_revision;
    const effective = same ? remote : draft;
    if (material?.skill !== "writing" || !effective.body.trim() || effective.submitted_version === effective.version) continue;
    const taskId = effective.study_task_id === undefined ? remote?.study_task_id : effective.study_task_id;
    result.push({ material, task: pendingPracticeTask(data, material, taskId), updatedAt: effective.updated_at, draft: effective, local: !!local && !same });
  }
  return result.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.material.id.localeCompare(b.material.id));
}
