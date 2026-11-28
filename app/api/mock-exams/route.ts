import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, HttpError, requireUser } from "@/lib/server-auth";
import { availableMaterial } from "@/lib/micro-server";
import { accessibleMaterial, fileToken } from "@/lib/file-access";
import { hasListeningAudio } from "@/lib/practice-sessions";
import { isGradableQuestion } from "@/lib/study";
import { advanceMock, changeMock, mockReceipt, newMockRun, type MockKind, type MockPaper, type MockPart, type MockRun } from "@/lib/mock-exam";

const Id = z.string().uuid();
const Part = z.object({ material: Id, revision: z.number().int().positive(), seconds: z.number().int().min(1).max(1800).optional() });
const Paper = z.object({ id: Id, title: z.string().trim().min(1).max(200), kind: z.enum(["academic", "speaking"]), parts: z.array(Part).min(3).max(9), enabled: z.boolean() });
type PaperRow = z.infer<typeof Paper>;
const Start = z.object({ id: Id, paperId: Id });
const Change = z.object({
  id: Id, version: z.number().int().positive(), stage: z.number().int().min(0).max(3),
  mutationId: Id.optional(),
  action: z.enum(["sync", "submit", "interrupt"]),
  answers: z.record(z.string().max(175), z.string().max(30000)).optional(),
  flags: z.array(z.string().max(175)).max(80).optional(),
});
type Context = Awaited<ReturnType<typeof requireUser>>;
type RunRow = { state: MockRun; paper_snapshot: MockPaper; version: number };

async function member(request: Request) {
  const auth = await requireUser(request);
  if (auth.profile.track !== "academic") throw new HttpError(403, "Academic mock exams only");
  return auth;
}

function expectedSkills(kind: MockKind) {
  return kind === "speaking" ? ["speaking", "speaking", "speaking"] :
    ["listening", "listening", "listening", "listening", "reading", "reading", "reading", "writing", "writing"];
}

async function requireApprovedRights(auth: Context, documentId: string | null | undefined) {
  if (!documentId) throw new HttpError(409, "资料使用许可须完成审核 / Source rights review required");
  const rights = await auth.admin.from("source_documents").select("rights_review_status").eq("id", documentId).maybeSingle();
  if (rights.error) throw rights.error;
  if (rights.data?.rights_review_status !== "approved")
    throw new HttpError(409, "资料使用许可须完成审核 / Source rights review required");
}

async function resolvePaper(auth: Context, paper: PaperRow): Promise<MockPaper> {
  const skills = expectedSkills(paper.kind);
  if (paper.parts.length !== skills.length || new Set(paper.parts.map(part => part.material)).size !== skills.length)
    throw new HttpError(409, "套卷缺少独立部分 / Missing or duplicate parts");
  const parts = await Promise.all(paper.parts.map(async (item, index): Promise<MockPart> => {
    const material = await availableMaterial(auth.admin, auth.userId, item.material);
    if (material.skill !== skills[index] || (material.revision ?? 1) !== item.revision ||
      (material.training_kind && material.training_kind !== "none") || !material.prompt.trim() || !material.license_name.trim())
      throw new HttpError(409, "题目版本、科目或许可需重新核对 / Check the source version, subject and licence");
    await requireApprovedRights(auth, material.source_document_id);
    const objective = material.skill === "reading" || material.skill === "listening";
    if (objective && (!material.questions.length || new Set(material.questions.map(q => q.id)).size !== material.questions.length ||
      material.questions.some(q => q.verified !== true || !isGradableQuestion(q) ||
        (q.answer_mode !== undefined && !["text", "single_choice", "multi_choice"].includes(q.answer_mode)))))
      throw new HttpError(409, "客观题须完成核验并使用支持的题型 / Verified, supported objective questions required");
    const audio = material.skill === "listening";
    if ((audio && (!item.seconds || !hasListeningAudio(material))) || (material.skill === "reading" && !material.passage.trim()))
      throw new HttpError(409, "缺少听力录音、时长或阅读原文 / Missing listening audio, runtime or passage");
    const figure = material.file_kind?.startsWith("image/") && material.file_path;
    if (figure || audio) await accessibleMaterial(auth.userId, material.id, auth.sessionId);
    return {
      id: material.id, revision: item.revision, sourceDocumentId: material.source_document_id ?? undefined,
      title: material.title, prompt: material.prompt,
      passage: material.skill === "reading" ? material.passage : "", questions: material.questions,
      audioSeconds: audio ? item.seconds : undefined, asset: audio || figure ? material.id : undefined,
    };
  }));
  const listening = parts.slice(0, 4);
  const reading = parts.slice(4, 7);
  const count = (group: MockPart[]) => group.reduce((sum, part) => sum + part.questions.length, 0);
  const audioSeconds = listening.reduce((sum, part) => sum + (part.audioSeconds ?? 0), 0);
  if (paper.kind === "academic" && (count(listening) !== 40 || count(reading) !== 40 || audioSeconds < 1680 || audioSeconds > 1920))
    throw new HttpError(409, "听力和阅读各需 40 题，录音合计需 28–32 分钟 / Each objective section needs 40 questions and the audio must run for 28–32 minutes");
  return { id: paper.id, title: paper.title, kind: paper.kind, stages: paper.kind === "academic" ? [
    { key: "listening", seconds: audioSeconds + 120, parts: listening },
    { key: "reading", seconds: 3600, parts: reading },
    { key: "writing", seconds: 3600, parts: parts.slice(7) },
  ] : [
    { key: "interview", seconds: 270, parts: [parts[0]] },
    { key: "preparation", seconds: 60, parts: [parts[1]] },
    { key: "longTurn", seconds: 120, parts: [parts[1]] },
    { key: "discussion", seconds: 270, parts: [parts[2]] },
  ] };
}

async function loadRun(auth: Context, id: string): Promise<RunRow> {
  const result = await auth.admin.from("mock_runs").select("state,paper_snapshot,version").eq("owner_id", auth.userId).eq("id", id).maybeSingle();
  if (result.error) throw result.error;
  if (!result.data) throw new HttpError(404, "模考不存在 / Mock exam unavailable");
  return result.data;
}

async function commit(auth: Context, row: RunRow, state: MockRun, onConflict?: () => void): Promise<RunRow> {
  if (state === row.state) return row;
  const version = row.version + 1;
  const next = { ...state, version };
  const result = await auth.admin.from("mock_runs").update({ state: next, version, status: next.status, updated_at: new Date().toISOString() })
    .eq("owner_id", auth.userId).eq("id", state.id).eq("version", row.version).is("purged_at", null).select("state,paper_snapshot,version").maybeSingle();
  if (result.error) throw result.error;
  if (result.data) return result.data;
  onConflict?.();
  return loadRun(auth, state.id);
}

async function availableParts(auth: Context, parts: MockPart[]) {
  try {
    await Promise.all(parts.map(async part => {
      const material = await availableMaterial(auth.admin, auth.userId, part.id);
      await requireApprovedRights(auth, part.sourceDocumentId ?? material.source_document_id);
      if (part.asset && (material.revision ?? 1) !== part.revision)
        throw new HttpError(409, "Attachment version changed");
    }));
    return true;
  } catch (error) {
    if (!(error instanceof HttpError) || ![403, 404, 409].includes(error.status)) throw error;
    return false;
  }
}

async function unavailableResponse(auth: Context, row: RunRow) {
  let latest = row;
  for (let attempt = 0; latest.state.status === "active" && attempt < 3; attempt++)
    latest = await commit(auth, latest, { ...latest.state, status: "interrupted" });
  const retained = latest.state;
  if (retained.status === "active") throw new HttpError(409, "试卷已不可访问，请刷新 / Paper unavailable; refresh the session");
  return NextResponse.json({ ...mockReceipt(retained, { ...row.paper_snapshot, stages: [] }, Date.now()), unavailable: true },
    { headers: { "Cache-Control": "private, no-store" } });
}

async function response(auth: Context, row: RunRow, status = 200, checkedStage?: number) {
  const paper = row.paper_snapshot;
  const unique = new Map(paper.stages.flatMap(stage => stage.parts).map(part => [part.id, part]));
  const receipt = mockReceipt(row.state, paper, Date.now());
  const visible = receipt.result ? Array.from(unique.values()) : receipt.current?.parts ?? [];
  if ((receipt.result || checkedStage !== row.state.stage) && !await availableParts(auth, visible)) return unavailableResponse(auth, row);
  for (const stage of [...(receipt.current ? [receipt.current] : []), ...(receipt.result ?? [])]) {
    stage.parts = stage.parts.map(({ sourceDocumentId: _sourceDocumentId, ...part }) => ({ ...part, asset: part.asset
      ? "/api/files/view?token=" + encodeURIComponent(fileToken(auth.userId, part.id, auth.sessionId)) : undefined }));
  }
  return NextResponse.json(receipt, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  try {
    const auth = await member(request);
    const params = new URL(request.url).searchParams;
    if (params.has("configure")) {
      if (auth.profile.role !== "admin") throw new HttpError(403, "Administrator required");
      const configured = await auth.admin.from("mock_papers").select("*").order("title").limit(100);
      if (configured.error) throw configured.error;
      return NextResponse.json({ configurations: configured.data });
    }
    const id = params.get("id");
    if (id) {
      const row = await loadRun(auth, Id.parse(id));
      return await response(auth, await commit(auth, row, advanceMock(row.state, row.paper_snapshot, Date.now())));
    }
    const [configured, history] = await Promise.all([
      auth.admin.from("mock_papers").select("*").eq("enabled", true).limit(50),
      auth.admin.from("mock_runs").select("id,paper_id,status,state").eq("owner_id", auth.userId).order("updated_at", { ascending: false }).limit(40),
    ]);
    if (configured.error) throw configured.error;
    if (history.error) throw history.error;
    const papers = await Promise.all(configured.data.map(async source => {
      const row = Paper.parse(source);
      try {
        const paper = await resolvePaper(auth, row);
        return { id: paper.id, kind: paper.kind, title: paper.title, seconds: paper.stages.reduce((sum, stage) => sum + stage.seconds, 0) };
      } catch (error) {
        if (!(error instanceof HttpError) || error.status >= 500) throw error;
        if (error.status === 403 || error.status === 404) return null;
        return { id: row.id, kind: row.kind, title: row.title, error: error.message };
      }
    }));
    return NextResponse.json({ papers: papers.filter(Boolean), history: history.data.map(row => {
      const { id, paperId, title, kind, status } = row.state as MockRun;
      return { id, paperId, title, kind, status };
    }) });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const auth = await member(request);
    const input = Start.parse(await request.json());
    const active = await auth.admin.from("mock_runs").select("state,paper_snapshot,version")
      .eq("owner_id", auth.userId).or(`id.eq.${input.id},status.eq.active`).limit(2);
    if (active.error) throw active.error;
    for (const row of active.data as RunRow[]) {
      const updated = await commit(auth, row, advanceMock(row.state, row.paper_snapshot, Date.now()));
      if (updated.state.id === input.id || updated.state.status === "active") return await response(auth, updated);
    }
    const result = await auth.admin.from("mock_papers").select("*").eq("id", input.paperId).eq("enabled", true).maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) throw new HttpError(404, "套卷未开放 / Paper unavailable");
    const paper = await resolvePaper(auth, Paper.parse(result.data));
    const state = newMockRun(input.id, paper, Date.now());
    const saved = await auth.admin.from("mock_runs").insert({
      id: state.id, owner_id: auth.userId, paper_id: paper.id, status: state.status,
      state, paper_snapshot: paper, version: 1,
    }).select("state,paper_snapshot,version").single();
    if (saved.error?.code === "23505") throw new HttpError(409, "已有模考会话，请刷新 / A mock session already exists; refresh");
    if (saved.error) throw saved.error;
    return await response(auth, saved.data);
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: Request) {
  const receivedAt = Date.now();
  try {
    const auth = await member(request);
    const input = Change.parse(await request.json());
    if (Object.keys(input.answers ?? {}).length > 80) throw new HttpError(400, "Too many answers");
    const row = await loadRun(auth, input.id);
    if (row.state.status !== "active") return await response(auth, row);
    if (input.mutationId && row.state.lastMutationId === input.mutationId)
      return await response(auth, await commit(auth, row, advanceMock(row.state, row.paper_snapshot, Date.now())));
    // Check the current stage before accepting or grading any new input.
    if (!await availableParts(auth, row.paper_snapshot.stages[row.state.stage].parts)) return await unavailableResponse(auth, row);
    if (input.version !== row.version) {
      const latest = await commit(auth, row, advanceMock(row.state, row.paper_snapshot, Date.now()));
      return await response(auth, latest, 409, row.state.stage);
    }
    const updated = changeMock(row.state, row.paper_snapshot, input, receivedAt);
    let conflict = false;
    const committed = await commit(auth, row, updated, () => { conflict = true; });
    const alreadyApplied = input.mutationId && committed.state.lastMutationId === input.mutationId;
    return await response(auth, committed, conflict && !alreadyApplied ? 409 : 200, row.state.stage);
  } catch (error) { return apiError(error); }
}

export async function PUT(request: Request) {
  try {
    const auth = await member(request);
    if (auth.profile.role !== "admin") throw new HttpError(403, "Administrator required");
    const paper = Paper.parse(await request.json());
    if (paper.enabled) await resolvePaper(auth, paper);
    const result = await auth.admin.from("mock_papers").upsert(paper);
    if (result.error) throw result.error;
    return NextResponse.json({ id: paper.id });
  } catch (error) { return apiError(error); }
}
