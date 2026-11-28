import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, HttpError, requireUser } from "@/lib/server-auth";

const Input = z.object({
  materialId: z.string().uuid(),
  body: z.string().max(100000),
  version: z.number().int().min(0),
  materialRevision: z.number().int().positive().optional(),
  studyTaskId: z.string().uuid().nullable().optional(),
});
const Submitted = z.object({ attemptId: z.string().uuid(), version: z.number().int().positive() });

export async function PUT(request: Request) {
  try {
    const { userId, profile, admin } = await requireUser(request);
    const { materialId, body, version, materialRevision, studyTaskId } = Input.parse(
      await request.json(),
    );
    const { data: material, error: materialError } = await admin
      .from("materials")
      .select("id,owner_id,skill,visibility,approval,revision")
      .eq("id", materialId)
      .maybeSingle();
    if (materialError) throw materialError;
    if (!material || material.skill !== "writing")
      throw new HttpError(403, "Writing material unavailable");
    let canPractice =
      material.owner_id === userId ||
      (material.visibility === "shared" &&
        (material.approval === "approved" || profile.role === "admin"));
    if (!canPractice) {
      const { data: grant, error: grantError } = await admin
        .from("share_grants")
        .select("id")
        .eq("target_type", "material")
        .eq("target_id", materialId)
        .eq("recipient_id", userId)
        .is("revoked_at", null)
        .limit(1)
        .maybeSingle();
      if (grantError) throw grantError;
      canPractice = !!grant;
    }
    if (!canPractice) throw new HttpError(403, "Writing material unavailable");
    const { data: existing, error: readError } = await admin
      .from("writing_drafts")
      .select("*")
      .eq("owner_id", userId)
      .eq("material_id", materialId)
      .maybeSingle();
    if (readError) throw readError;
    const sourceRevision =
      existing?.material_revision ?? materialRevision ?? material.revision;
    const source = await admin
      .from("material_versions")
      .select("id")
      .eq("material_id", materialId)
      .eq("revision", sourceRevision)
      .maybeSingle();
    if (source.error) throw source.error;
    if (!source.data) throw new HttpError(409, "Prompt version unavailable");
    if (existing && existing.body === body &&
      (materialRevision === undefined || existing.material_revision === materialRevision) &&
      (studyTaskId === undefined || (existing.study_task_id ?? null) === studyTaskId))
      return NextResponse.json({ draft: existing });
    if (existing && existing.version !== version)
      return NextResponse.json(
        { error: "draft_conflict", serverDraft: existing },
        { status: 409 },
      );
    if (!existing && version !== 0)
      return NextResponse.json(
        { error: "draft_conflict", serverDraft: null },
        { status: 409 },
      );
    let taskId = existing?.study_task_id ?? null;
    if (studyTaskId !== undefined && studyTaskId !== taskId) {
      taskId = null;
      if (studyTaskId) {
        const { data: task, error } = await admin.from("study_tasks")
          .select("owner_id,skill,status,material_id,review_attempt_id,question_id").eq("id", studyTaskId).maybeSingle();
        if (error) throw error;
        if (task && task.owner_id !== userId) throw new HttpError(403, "Task unavailable");
        if (task && task.status === "todo" && task.skill === "writing" && !task.review_attempt_id && !task.question_id &&
          (!task.material_id || task.material_id === materialId)) taskId = studyTaskId;
      }
    }
    if (existing) {
      const { data, error } = await admin
        .from("writing_drafts")
        .update({
          body,
          material_revision: sourceRevision,
          study_task_id: taskId,
          version: version + 1,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id)
        .eq("version", version)
        .select("*")
        .maybeSingle();
      if (error) throw error;
      if (data) return NextResponse.json({ draft: data });
    } else {
      const { data, error } = await admin
        .from("writing_drafts")
        .insert({
          owner_id: userId,
          material_id: materialId,
          material_revision: sourceRevision,
          study_task_id: taskId,
          body,
          version: 1,
        })
        .select("*")
        .single();
      if (!error) return NextResponse.json({ draft: data });
      if (error.code !== "23505") throw error;
    }
    const { data: current } = await admin
      .from("writing_drafts")
      .select("*")
      .eq("owner_id", userId)
      .eq("material_id", materialId)
      .single();
    return NextResponse.json(
      { error: "draft_conflict", serverDraft: current },
      { status: 409 },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { userId, admin } = await requireUser(request);
    const { attemptId, version } = Submitted.parse(await request.json());
    const attempt = await admin.from("practice_attempts").select("material_id,material_revision,answer_body")
      .eq("id", attemptId).eq("owner_id", userId).eq("skill", "writing").is("purged_at", null).maybeSingle();
    if (attempt.error) throw attempt.error;
    const essay = attempt.data?.answer_body?.essay;
    if (!attempt.data?.material_id || typeof essay !== "string") throw new HttpError(404, "Writing submission unavailable");
    const marked = await admin.rpc("mark_writing_draft_submitted", { member_id: userId, attempt_id: attemptId, draft_version: version });
    if (marked.error) throw marked.error;
    return NextResponse.json({ draft: marked.data });
  } catch (error) { return apiError(error); }
}
