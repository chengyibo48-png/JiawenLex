"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch, ApiError } from "@/lib/supabase";
import { archiveLocalValue, clearLocalDraft, saveLocalDraft } from "@/lib/offline-drafts";
import { mockDeviceCopies, mockDraftSlot, type MockDeviceCopy, type MockPendingDraft } from "@/lib/mock-local-drafts";
import { demoMockPapers } from "@/lib/demo-mock";
import { advanceMock, canSubmitMockStage, changeMock, mockField, mockReceipt, mockScore, mockStages, newMockRun, responseField, type MockChange, type MockEntries, type MockKind, type MockReceipt, type MockRun, type MockStage } from "@/lib/mock-exam";
import { hasQuestionAnswer } from "@/lib/question-progress";
import { nextCalendarDate } from "@/lib/learning-flow";
import { localDate, startOfWeek } from "@/lib/study";
import type { Feedback, Language, StudyTask, WorkspaceData } from "@/lib/types";
import { t } from "./workspace";
import type { ViewActions } from "./views";
import { MockPaperEditor } from "./mock-paper-editor";
import { configuredTextFeedback, requestTextFeedback } from "./text-feedback";

type PaperOption = { id: string; title: string; kind: MockKind; seconds?: number; error?: string };
type History = Pick<MockRun, "id" | "paperId" | "title" | "kind" | "status">;
type Pending = MockPendingDraft;
const stageLabel = (key: string, lang: Language) => mockStages[key as keyof typeof mockStages]?.[lang === "zh" ? 0 : 1] ?? key;
const demoKey = "jiawenlex-mock-demo";
const readDemo = (key: string): MockRun[] => JSON.parse(localStorage.getItem(key) ?? "[]");

function saveDemo(key: string, run: MockRun) {
  localStorage.setItem(key, JSON.stringify([run, ...readDemo(key).filter(item => item.id !== run.id)].slice(0, 40)));
}

export function MockExamView({ data, actions, sessionId }: {
  data: WorkspaceData; actions: ViewActions; sessionId?: string;
}) {
  const lang = data.profile.language;
  const owner = data.profile.id;
  const demoHistoryKey = owner === "demo-guest" ? "jiawenlex-mock-guest" : demoKey;
  const client = actions.client;
  const [options, setOptions] = useState<PaperOption[]>([]);
  const [history, setHistory] = useState<History[]>([]);
  const [chosen, setChosen] = useState<PaperOption>();
  const [receipt, setReceipt] = useState<MockReceipt>();
  const receiptRef = useRef<MockReceipt | undefined>(undefined);
  const [now, setNow] = useState(0);
  const offset = useRef(0);
  const [partIndex, setPartIndex] = useState(0);
  const [answers, setAnswers] = useState<MockEntries>({});
  const [flags, setFlags] = useState<string[]>([]);
  const pending = useRef<Pending | null>(null);
  const localWrite = useRef<{ edit: Pending; write: ReturnType<typeof saveLocalDraft> } | null>(null);
  const mutation = useRef<{ id: string; action: MockChange["action"]; version: number; edit: Pending | null } | null>(null);
  const [writerId] = useState(() => crypto.randomUUID());
  const [deviceCopies, setDeviceCopies] = useState<MockDeviceCopy[]>([]);
  const [restoredCopies, setRestoredCopies] = useState<string[]>([]);
  const [deviceCopyError, setDeviceCopyError] = useState(false);
  const copiesLoad = useRef(0);
  const [error, setError] = useState("");
  const [saveState, setSaveState] = useState<"saved" | "saving" | "local">("saved");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [reload, setReload] = useState(0);
  const requestLock = useRef(false);
  const startId = useRef<string | null>(null);
  const mounted = useRef(false);
  const [clips, setClips] = useState<Record<number, string>>({});
  const [savedClips, setSavedClips] = useState<Record<number, string>>({});
  const [clipBusy, setClipBusy] = useState<number | null>(null);
  const [assessment, setAssessment] = useState<Record<string, Feedback>>({});
  const [resultBusy, setResultBusy] = useState<string | null>(null);
  const clipBlobs = useRef(new Map<number, Blob>());
  const clipUrls = useRef<string[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const [microphone, setMicrophone] = useState(false);

  const run = receipt?.run;
  const current = receipt?.current;
  const part = current?.parts[partIndex] ?? current?.parts[0];
  const objective = current?.key === "listening" || current?.key === "reading";
  const remaining = run?.status === "active" ? Math.max(0, Math.ceil((run.deadline - now) / 1000)) : 0;
  async function loadRecordings(id: string) {
    if (!client) return;
    const result = await apiFetch(client, "/api/mock-exams/recordings?id=" + encodeURIComponent(id)) as { recordings: Record<number, string> };
    setSavedClips(result.recordings);
  }
  useEffect(() => {
    if (run?.status === "completed" && run.kind === "speaking" && receipt?.result && client)
      void loadRecordings(run.id).catch(cause => setError(cause.message));
  }, [run?.id, run?.status, client, !!receipt?.result]);

  function receive(next: MockReceipt) {
    const previous = receiptRef.current;
    receiptRef.current = next;
    offset.current = next.now - Date.now();
    if (!mounted.current) return;
    setReceipt(next);
    setNow(next.now);
    if (previous?.run.stage !== next.run.stage || previous?.run.id !== next.run.id) setPartIndex(0);
    setAnswers(next.run.answers);
    setFlags(next.run.flags);
  }

  async function fetchRun(id: string) {
    if (client) return await apiFetch(client, "/api/mock-exams?id=" + encodeURIComponent(id), { signal: AbortSignal.timeout(15000) }) as MockReceipt;
    const row = readDemo(demoHistoryKey).find(item => item.id === id);
    const paper = demoMockPapers.find(item => item.id === row?.paperId);
    if (!row || !paper) throw new Error(t(lang, "找不到模考记录", "Mock session unavailable"));
    const currentTime = Date.now();
    const advanced = advanceMock(row, paper, currentTime);
    if (advanced !== row) saveDemo(demoHistoryKey, { ...advanced, version: row.version + 1 });
    return mockReceipt(advanced === row ? row : { ...advanced, version: row.version + 1 }, paper, currentTime);
  }

  function draftSlot(id: string) { return mockDraftSlot(id, writerId); }
  async function loadCopies(id: string) {
    const load = ++copiesLoad.current;
    try {
      const copies = await mockDeviceCopies(owner, id, writerId);
      if (mounted.current && load === copiesLoad.current) {
        setDeviceCopies(copies);
        setDeviceCopyError(false);
      }
    } catch {
      if (mounted.current && load === copiesLoad.current) setDeviceCopyError(true);
    }
  }
  function keepCopy(id: string, edit: Pending) {
    const key = crypto.randomUUID();
    setDeviceCopies(previous => [{ id: key, updatedAt: new Date().toISOString(), edit }, ...previous]);
    return archiveLocalValue(owner, draftSlot(id), JSON.stringify(edit), edit.version)
      .then(() => { clearSavedDraft(id, edit); return loadCopies(id); })
      .catch(() => setDeviceCopyError(true));
  }
  function persist(id: string, edit: Pending) {
    if (localWrite.current?.edit === edit) return localWrite.current.write;
    const write = saveLocalDraft(owner, draftSlot(id), JSON.stringify(edit), edit.version);
    localWrite.current = { edit, write };
    void write.catch(() => { if (localWrite.current?.write === write) localWrite.current = null; });
    return write;
  }

  function clearSavedDraft(id: string, edit: Pending | null) {
    const item = localWrite.current;
    if (!edit || item?.edit !== edit) return;
    void item.write.then(saved => clearLocalDraft(owner, draftSlot(id), saved.revision)).catch(() => undefined);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stream.current?.getTracks().forEach(track => track.stop());
      clipUrls.current.forEach(url => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoaded(false);
    setError("");
    void (async () => {
      if (sessionId) {
        await loadCopies(sessionId);
        const next = await fetchRun(sessionId);
        if (!active) return;
        receive(next);
      } else if (client) {
        const response = await apiFetch(client, "/api/mock-exams") as { papers: PaperOption[]; history: History[] };
        if (!active) return;
        setOptions(response.papers);
        setHistory(response.history);
      } else {
        setOptions(demoMockPapers.map(paper => ({ ...paper, seconds: paper.stages.reduce((sum, stage) => sum + stage.seconds, 0) })));
        setHistory(readDemo(demoHistoryKey));
      }
    })().catch(cause => { if (active) setError(String(cause instanceof Error ? cause.message : cause)); })
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [sessionId, client, owner, reload]);

  useEffect(() => {
    if (run?.status !== "active") return;
    const interval = window.setInterval(() => setNow(Date.now() + offset.current), 250);
    return () => window.clearInterval(interval);
  }, [run?.status]);

  async function update(action: MockChange["action"]) {
    const existing = receiptRef.current?.run;
    if (!existing || requestLock.current || existing.status !== "active") return false;
    const edit = pending.current;
    if (action === "sync" && !edit && Date.now() + offset.current < existing.deadline) return true;
    requestLock.current = true;
    setBusy(true);
    setSaveState("saving");
    setError("");
    if (!mutation.current || mutation.current.action !== action || mutation.current.version !== existing.version || mutation.current.edit !== edit)
      mutation.current = { id: crypto.randomUUID(), action, version: existing.version, edit };
    const payload: MockChange = { action, version: existing.version, stage: existing.stage, mutationId: mutation.current.id, answers: edit?.answers, flags: edit?.flags };
    try {
      let next: MockReceipt;
      let conflict = false;
      if (client) {
        try {
          next = await apiFetch(client, "/api/mock-exams", { method: "PATCH", body: JSON.stringify({ id: existing.id, ...payload }), signal: AbortSignal.timeout(15000) }) as MockReceipt;
        } catch (cause) {
          if (!(cause instanceof ApiError) || cause.status !== 409 || !cause.body.run) throw cause;
          conflict = true;
          next = cause.body as unknown as MockReceipt;
        }
      } else {
        const paper = demoMockPapers.find(item => item.id === existing.paperId)!;
        const stored = readDemo(demoHistoryKey).find(item => item.id === existing.id) ?? existing;
        const timestamp = Date.now();
        const retry = stored.lastMutationId === payload.mutationId;
        conflict = !retry && stored.version !== payload.version;
        const calculated = conflict || retry ? advanceMock(stored, paper, timestamp) : changeMock(stored, paper, payload, timestamp);
        const changed = calculated === stored ? stored : { ...calculated, version: stored.version + 1 };
        if (changed !== stored) saveDemo(demoHistoryKey, changed);
        next = mockReceipt(changed, paper, timestamp);
      }
      const late = !!edit && (Object.entries(edit.answers).some(([key, value]) => (next.run.answers[key] ?? "") !== value) ||
        edit.flags.length !== next.run.flags.length || edit.flags.some(key => !next.run.flags.includes(key)));
      const latest = pending.current;
      const editsDuringSave = latest && latest !== edit;
      const needsRecovery = !!edit && (conflict || late);
      if (needsRecovery || editsDuringSave && (conflict || next.run.stage !== existing.stage || next.run.status !== "active")) {
        const retained = latest ?? edit;
        if (retained) void keepCopy(existing.id, retained);
        pending.current = null;
      } else if (editsDuringSave) {
        const rebased = { ...latest, version: next.run.version };
        pending.current = rebased;
        void persist(existing.id, rebased).catch(() => undefined);
      } else {
        pending.current = null;
        clearSavedDraft(existing.id, edit);
      }
      receive(next);
      const unsent = pending.current;
      if (unsent) {
        setAnswers({ ...next.run.answers, ...unsent.answers });
        setFlags(unsent.flags);
      }
      setSaveState(unsent ? "local" : "saved");
      mutation.current = null;
      return !conflict;
    } catch (cause) {
      const latest = pending.current;
      if (latest) {
        try { await persist(existing.id, latest); setSaveState("local"); }
        catch { setError(t(lang, "云端和本机均未保存，请留在此页重试。", "Cloud and device saves failed. Stay here and retry.")); return false; }
      } else setSaveState("saved");
      setError(cause instanceof Error ? cause.message : t(lang, "同步失败", "Sync failed"));
      return false;
    } finally { requestLock.current = false; setBusy(false); }
  }

  useEffect(() => {
    if (run?.status === "active" && remaining === 0 && !busy && !error && loaded) void update("sync");
    const online = () => {
      if (run?.status === "active") void update("sync");
      else if (sessionId && !run) setReload(value => value + 1);
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [run?.status, remaining, busy, error, loaded, sessionId]);

  useEffect(() => {
    if (run?.status !== "active" || saveState !== "local" || error) return;
    const timer = window.setTimeout(() => void update("sync"), 650);
    return () => window.clearTimeout(timer);
  }, [answers, flags, run?.status, saveState, error]);

  function restoreLocalAnswers(copy: MockDeviceCopy) {
    const recovery = copy.edit;
    if (!run || busy || !loaded || remaining === 0 || run.status !== "active" || recovery.stage !== run.stage) return;
    if (!window.confirm(t(lang, "用本机副本恢复这些答案与标记？", "Restore these answers and flags from this device?"))) return;
    const edit = { ...recovery, version: run.version, answers: { ...pending.current?.answers, ...recovery.answers } };
    pending.current = edit;
    setAnswers({ ...answers, ...edit.answers });
    setFlags(edit.flags);
    setSaveState("saving");
    setError("");
    void persist(run.id, edit).then(() => {
      setRestoredCopies(previous => [...previous, copy.id]);
      if (pending.current === edit) setSaveState("local");
    }).catch(() => { if (pending.current === edit) void update("sync"); });
  }

  async function refreshListening() {
    const existing = receiptRef.current?.run;
    if (!existing || requestLock.current) return;
    requestLock.current = true;
    try {
      const next = await fetchRun(existing.id);
      const edit = pending.current;
      if (edit && (next.run.stage !== existing.stage || next.run.version !== existing.version || next.run.status !== "active")) {
        await keepCopy(existing.id, edit);
        if (pending.current === edit) {
          pending.current = null;
          setSaveState("saved");
        } else {
          // A newer edit arrived while the conflict copy was being written.
          return;
        }
      }
      receive(next);
      if (pending.current) {
        setAnswers({ ...next.run.answers, ...pending.current.answers });
        setFlags(pending.current.flags);
      }
    } finally { requestLock.current = false; }
  }

  useEffect(() => {
    if (run?.status !== "active") return;
    actions.registerPracticeGuard(async () => {
      const edit = pending.current;
      if (edit) {
        try { await persist(run.id, edit); }
        catch { return window.confirm(t(lang, "本机暂存失败。仍要离开吗？", "Device save failed. Leave anyway?")); }
      }
      return window.confirm(t(lang, "离开后模考仍会计时。确定离开？", "The mock timer keeps running. Leave this page?"));
    });
    return () => actions.registerPracticeGuard(null);
  }, [run?.id, run?.status]);

  function editAnswer(key: string, value: string) {
    if (!run || !loaded || remaining === 0) return;
    const edit = { stage: run.stage, version: run.version, answers: { ...pending.current?.answers, [key]: value }, flags };
    pending.current = edit;
    setAnswers({ ...answers, [key]: value });
    setSaveState("saving");
    void persist(run.id, edit).then(() => {
      if (pending.current === edit) setSaveState("local");
    }).catch(() => {
      if (pending.current === edit) void update("sync");
    });
  }

  function toggleFlag(key: string) {
    if (!run || !loaded || remaining === 0) return;
    const next = flags.includes(key) ? flags.filter(flag => flag !== key) : [...flags, key];
    const edit = { stage: run.stage, version: run.version, answers: pending.current?.answers ?? {}, flags: next };
    pending.current = edit;
    setFlags(next);
    setSaveState("saving");
    void persist(run.id, edit).then(() => {
      if (pending.current === edit) setSaveState("local");
    }).catch(() => { if (pending.current === edit) void update("sync"); });
  }

  async function enableMicrophone() {
    try {
      if (typeof MediaRecorder === "undefined") throw new Error("MediaRecorder unavailable");
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicrophone(true);
    } catch {
      setError(t(lang, "无法录音，可继续文字演练。", "Microphone unavailable. You can continue in text mode."));
    }
  }

  useEffect(() => {
    if (!microphone || !stream.current || run?.status !== "active" || run.kind !== "speaking" || current?.key === "preparation") return;
    const mimeType = ["audio/webm;codecs=opus", "audio/mp4"].find(type => MediaRecorder.isTypeSupported(type));
    let recorder: MediaRecorder;
    try { recorder = new MediaRecorder(stream.current, { mimeType, audioBitsPerSecond: 48000 }); }
    catch { setMicrophone(false); setError(t(lang, "此设备无法开始录音，可继续文字演练。", "This device cannot start recording. Continue in text mode.")); return; }
    const chunks: Blob[] = [];
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      if (!mounted.current || !chunks.length) return;
      const blob = new Blob(chunks, { type: recorder.mimeType });
      clipBlobs.current.set(run.stage, blob);
      const url = URL.createObjectURL(blob);
      clipUrls.current.push(url);
      setClips(previous => ({ ...previous, [run.stage]: url }));
    };
    recorder.onerror = () => setError(t(lang, "录音中断，可继续文字演练。", "Recording interrupted. Continue in text mode."));
    try { recorder.start(); } catch { setError(t(lang, "录音中断。", "Recording interrupted.")); }
    return () => { if (recorder.state !== "inactive") recorder.stop(); };
  }, [microphone, run?.stage, run?.status, run?.kind]);

  useEffect(() => {
    if (run && run.status !== "active") stream.current?.getTracks().forEach(track => track.stop());
  }, [run?.status]);

  async function start() {
    if (!chosen || requestLock.current) return;
    requestLock.current = true;
    setBusy(true);
    setError("");
    const id = startId.current ??= crypto.randomUUID();
    try {
      let next: MockReceipt;
      if (client) next = await apiFetch(client, "/api/mock-exams", { method: "POST", body: JSON.stringify({ id, paperId: chosen.id }) }) as MockReceipt;
      else {
        const active = readDemo(demoHistoryKey).find(item => item.status === "active");
        const previous = active ? await fetchRun(active.id) : null;
        const paper = demoMockPapers.find(item => item.id === chosen.id)!;
        if (previous?.run.status === "active") next = previous;
        else {
          const timestamp = Date.now();
          const created = newMockRun(id, paper, timestamp);
          saveDemo(demoHistoryKey, created);
          next = mockReceipt(created, paper, timestamp);
        }
      }
      receive(next);
      actions.recordPracticeLocation({ area: "mock", mock: next.run.id });
    } catch (cause) { setError(cause instanceof Error ? cause.message : t(lang, "开考失败", "Could not start")); }
    finally { requestLock.current = false; setBusy(false); }
  }

  function playSoundCheck() {
    const context = new AudioContext();
    const tone = context.createOscillator();
    const volume = context.createGain();
    volume.gain.value = 0.08;
    tone.connect(volume).connect(context.destination);
    tone.start();
    tone.stop(context.currentTime + .4);
    tone.onended = () => void context.close();
  }

  async function keepRecording(stage: number) {
    const blob = clipBlobs.current.get(stage);
    if (!client || !run || !blob || clipBusy !== null) return;
    if (!window.confirm(t(lang, "将此段录音保存到个人记录？录音将在一年后清理。", "Save this recording to your private history? It expires after one year."))) return;
    setClipBusy(stage);
    try {
      await apiFetch(client, `/api/mock-exams/recordings?id=${encodeURIComponent(run.id)}&stage=${stage}`,
        { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
      await loadRecordings(run.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : t(lang, "录音保存失败", "Recording save failed")); }
    finally { setClipBusy(null); }
  }

  async function reviewFeedback(id: string, prompt: string, answer: string, skill: "writing" | "speaking") {
    if (resultBusy || assessment[id]) return;
    setResultBusy(id);
    setError("");
    try {
      const config = await configuredTextFeedback(client, lang);
      const result = await requestTextFeedback(actions, lang, skill, prompt, answer, config);
      if (result) setAssessment(previous => ({ ...previous, [id]: result }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : t(lang, "反馈未生成", "Feedback was not generated")); }
    finally { setResultBusy(null); }
  }

  async function planReview(materialId: string, title: string, skill: "reading" | "listening") {
    if (resultBusy) return;
    const target = data.materials.find(material => material.id === materialId);
    const existing = data.tasks.find(task => task.owner_id === owner && task.material_id === materialId && task.status === "todo");
    if (existing) { actions.setView("plan"); return; }
    if (!target) { actions.openMicroTraining(); return; }
    setResultBusy(materialId);
    const date = nextCalendarDate(localDate(new Date(), data.profile.timezone));
    const task: StudyTask = {
      id: crypto.randomUUID(), owner_id: owner, week_start: startOfWeek(new Date(date + "T12:00:00")),
      planned_date: date, skill, title: t(lang, "复练 · " + title, "Revisit · " + title),
      minutes: 20, status: "todo", source: "manual", rationale: t(lang, "来自模考复盘", "From mock exam review"),
      material_id: materialId, created_at: new Date().toISOString(),
    };
    try {
      await actions.upsert("study_tasks", "tasks", task);
      actions.notify(t(lang, "已安排复练", "Review added to your plan"));
    } catch (cause) { setError(cause instanceof Error ? cause.message : t(lang, "安排失败", "Could not schedule review")); }
    finally { setResultBusy(null); }
  }

  if (data.profile.track !== "academic") return <p>{t(lang, "整套模考支持 Academic。", "Full mock exams are available for Academic.")}</p>;
  return <section className="page-stack mock-exam">
    {!run && <div className="section-heading"><div><h2>{t(lang, "雅思机考模考", "IELTS computer mock exams")}</h2><p>{t(lang, "连续完成听读写，或单独模拟口语。", "Sit Listening, Reading and Writing together, or practise Speaking separately.")}</p></div></div>}
    {!run && !loaded && <p role="status">{t(lang, "正在载入模考…", "Loading mock exams…")}</p>}
    {error && <p className="notice info" role="alert">{error} {(!run || run.status === "active") && <button type="button" className="text-link" onClick={() => run ? void update(mutation.current?.action ?? "sync") : setReload(value => value + 1)}>{t(lang, "重试", "Retry")}</button>}</p>}
    {(sessionId || run) && <section className="card">
      <div className="card-top"><h3>{t(lang, "本机作答副本", "Device answer copies")}</h3>
        <button className="text-link" onClick={() => { const id = run?.id ?? sessionId; if (id) void loadCopies(id); }}>{t(lang, "刷新本机副本", "Refresh device copies")}</button>
      </div>
      {deviceCopyError && <p role="status">{t(lang, "部分本机副本暂不可读取。", "Some device copies are unavailable.")}</p>}
      {deviceCopies.length === 0 && <p className="muted small">{t(lang, "暂无其他本机副本。", "No other device copies.")}</p>}
      {deviceCopies.map(copy => <details key={copy.id} className="mock-review-question">
        <summary>{receipt?.stages[copy.edit.stage] ? stageLabel(receipt.stages[copy.edit.stage].key, lang) : t(lang, `第 ${copy.edit.stage + 1} 阶段`, `Stage ${copy.edit.stage + 1}`)}
          {" · "}{new Date(copy.updatedAt).toLocaleString(lang === "zh" ? "zh-CN" : "en", { timeZone: data.profile.timezone })}
          {restoredCopies.includes(copy.id) && t(lang, " · 已恢复", " · Restored")}</summary>
        <pre className="mock-recovery">{Object.values(copy.edit.answers).join("\n\n")}</pre>
        {!!copy.edit.flags.length && <p>{t(lang, `${copy.edit.flags.length} 道题已标记`, `${copy.edit.flags.length} flagged`)}</p>}
        {run?.status === "active" && run.stage === copy.edit.stage && remaining > 0 && <button className="button secondary" disabled={busy || !loaded} onClick={() => restoreLocalAnswers(copy)}>{t(lang, "恢复本机答案", "Restore device answers")}</button>}
      </details>)}
    </section>}
    {!run && loaded && !chosen && <><div className="mock-options">
      {options.map(option => <article key={option.id} className="card"><h3>{option.title}</h3><p>{option.error ?? (option.kind === "speaking" ? t(lang, "Part 1–3 · 约 12 分钟", "Parts 1–3 · about 12 minutes") : t(lang, `听力、阅读、写作 · 约 ${Math.ceil((option.seconds ?? 0) / 60)} 分钟`, `Listening, Reading, Writing · about ${Math.ceil((option.seconds ?? 0) / 60)} min`))}</p><button className="button primary" disabled={!!option.error} onClick={() => setChosen(option)}>{t(lang, "查看考前说明", "View test instructions")}</button></article>)}
      {!options.length && <p>{t(lang, "目前没有开放的完整套卷。可以先进行题组练习或微训练。", "No full papers are available yet. Try question sets or micro training.")}</p>}
    </div><section className="card"><h3>{t(lang, "模考记录", "Mock exam history")}</h3>{history.length ? <ul className="mock-history">{history.map(item => <li key={item.id}><button className="text-link" onClick={() => actions.openMock(item.id)}>{item.title} · {item.status === "active" ? t(lang, "继续", "Resume") : item.status === "completed" ? t(lang, "结果", "Results") : t(lang, "已中断", "Interrupted")}</button></li>)}</ul> : <p>{t(lang, "暂无记录", "No mock exams yet")}</p>}</section></>}
    {!run && loaded && !chosen && client && data.profile.role === "admin" && <MockPaperEditor data={data} actions={actions} saved={() => setReload(value => value + 1)} />}
    {!run && chosen && <section className="card page-stack"><h3>{chosen.title}</h3>
      <p>{chosen.kind === "academic" ? t(lang, "听力按播放进度前进，结束后有 2 分钟检查。阅读和写作各 60 分钟。离开或刷新仍继续计时。", "Listening plays once, followed by two minutes to check. Reading and Writing each last 60 minutes. Time keeps running if you leave or reload.") : t(lang, "Part 2 准备 1 分钟，作答 2 分钟。录音只在当前页面提供考后回放。也可以用文字演练。", "Part 2 includes one minute to prepare and two to speak. Recordings can be played back on this page. You can also practise in text mode.")}</p>
      {!client && chosen.kind === "academic" && <p>{t(lang, "原创演示卷有完整题量和缩短的合成听力音频。", "The original demo has full question counts and shortened synthetic listening audio.")}</p>}
      <div className="button-row">
        {chosen.kind === "academic" ? <button className="button secondary" onClick={playSoundCheck}>{t(lang, "播放测试音", "Play test sound")}</button> :
          <button className="button secondary" disabled={microphone} onClick={() => void enableMicrophone()}>{microphone ? t(lang, "麦克风已就绪", "Microphone ready") : t(lang, "检查麦克风", "Check microphone")}</button>}
        <button className="button primary" disabled={busy} onClick={() => void start()}>{t(lang, "开始模考", "Start mock exam")}</button>
        <button className="button secondary" disabled={busy} onClick={() => { setChosen(undefined); startId.current = null; stream.current?.getTracks().forEach(track => track.stop()); setMicrophone(false); }}>{t(lang, "返回套卷", "Back to papers")}</button>
      </div>
    </section>}
    {run?.status === "active" && current && part && <>
      <header className="card mock-control"><div><h2>{stageLabel(current.key, lang)}</h2><p className="muted small">{receipt.stages.map((stage, index) => index === run.stage ? "[" + stageLabel(stage.key, lang) + "]" : stageLabel(stage.key, lang)).join(" / ")}</p></div><div><strong className="mock-time" role="timer" aria-label={t(lang, "剩余时间", "Time remaining")}>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</strong><p role="status" className="muted small">{saveState === "saved" ? t(lang, "已保存", "Saved") : saveState === "local" ? t(lang, "已在本机暂存", "Saved on this device") : t(lang, "正在保存…", "Saving…")}</p></div></header>
      {current.key === "listening" && <MockListening key={run.id} stage={current} elapsed={(now - run.startedAt) / 1000} lang={lang}
        refresh={refreshListening} />}
      {current.parts.length > 1 && <nav className="segmented mock-parts" aria-label={t(lang, "题目部分", "Test parts")}>{current.parts.map((item, index) => <button key={item.id} aria-pressed={partIndex === index} className={partIndex === index ? "active" : ""} onClick={() => setPartIndex(index)}>{current.key === "writing" ? "Task " + (index + 1) : t(lang, `第 ${index + 1} 部分`, `Part ${index + 1}`)}</button>)}</nav>}
      <div className={part.passage || part.table || part.asset && current.key === "writing" ? "mock-layout" : "page-stack"}>
        <section className="card page-stack"><h3>{part.title}</h3><p className="mock-passage">{part.prompt}</p>{part.passage && <p className="mock-passage">{part.passage}</p>}
          {part.table && <table className="mock-data-table"><thead><tr>{part.table.headings.map(heading => <th key={heading} scope="col">{heading}</th>)}</tr></thead><tbody>{part.table.rows.map(([label, ...values]) => <tr key={label}><th scope="row">{label}</th>{values.map((value, index) => <td key={index}>{value}</td>)}</tr>)}</tbody></table>}
          {part.asset && current.key === "writing" && <img className="question-figure" src={part.asset} alt={t(lang, "写作题图表", "Writing task figure")} />}</section>
        {objective ? <section className="card page-stack">
          <nav className="mock-question-nav" aria-label={t(lang, "题号导航", "Question navigation")}>{part.questions.map((question, index) => {
            const key = mockField(part, question.id);
            const number = current.parts.slice(0, partIndex).reduce((sum, item) => sum + item.questions.length, 0) + index + 1;
            return <button key={key} className="button secondary small" onClick={() => document.getElementById(key)?.focus()}>{number}{hasQuestionAnswer(answers[key], question) ? " ✓" : ""}{flags.includes(key) ? " ⚑" : ""}</button>;
          })}</nav>
          {part.questions.map((question, index) => {
            const key = mockField(part, question.id);
            const number = current.parts.slice(0, partIndex).reduce((sum, item) => sum + item.questions.length, 0) + index + 1;
            const value = answers[key] ?? "";
            return <div key={key} className="mock-question"><label htmlFor={key}>{number}. {question.prompt}</label>
              {question.choices?.length ? <select id={key} multiple={question.answer_mode === "multi_choice"} value={question.answer_mode === "multi_choice" ? readSelections(value) : value}
                disabled={remaining === 0} onChange={event => editAnswer(key, question.answer_mode === "multi_choice"
                  ? JSON.stringify(Array.from(event.currentTarget.selectedOptions, option => option.value)) : event.currentTarget.value)}>
                {question.answer_mode !== "multi_choice" && <option value="">{t(lang, "请选择", "Choose an answer")}</option>}{question.choices.map(choice => <option key={choice}>{choice}</option>)}
              </select> : <input id={key} disabled={remaining === 0} spellCheck={false} autoComplete="off" maxLength={2000} value={value} onChange={event => editAnswer(key, event.target.value)} />}
              <button className="text-link" aria-pressed={flags.includes(key)} disabled={remaining === 0} onClick={() => toggleFlag(key)}>{t(lang, "稍后复查", "Flag for review")}</button></div>;
          })}
        </section> : current.key !== "preparation" && <section className="card page-stack">{run.kind === "speaking" && <div><p role="status">{microphone ? t(lang, "正在录音", "Recording") : t(lang, "文字演练", "Text practice")}</p>{!microphone && <button className="button secondary" onClick={() => void enableMicrophone()}>{t(lang, "开启录音", "Enable recording")}</button>}</div>}
          <label>{run.kind === "speaking" ? t(lang, "回答文字", "Response text") : t(lang, "你的作文", "Your essay")}
            <textarea rows={12} spellCheck={false} disabled={remaining === 0} maxLength={30000} value={answers[mockField(part, responseField)] ?? ""} onChange={event => editAnswer(mockField(part, responseField), event.target.value)}/>
          </label>{current.key === "writing" && <p className="muted small">{(answers[mockField(part, responseField)] ?? "").trim().split(/\s+/).filter(Boolean).length} / {partIndex === 0 ? 150 : 250} {t(lang, "词（最低建议）", "words (minimum)")}</p>}</section>}
      </div>
      <div className="button-row"><button className="button primary" disabled={busy || !loaded || !canSubmitMockStage(current, run.deadline, now)} onClick={() => { if (window.confirm(t(lang, "提交当前部分？提交后无法返回编辑。", "Submit this section? Once submitted, it cannot be edited."))) void update("submit"); }}>{t(lang, "提交当前科目", "Submit section")}</button>
        <button className="button secondary" disabled={busy} onClick={() => { if (window.confirm(t(lang, "结束本次模考并保留已保存答案？", "End the mock and keep saved answers?"))) void update("interrupt"); }}>{t(lang, "中断模考", "Interrupt mock")}</button></div>
    </>}
    {run && run.status !== "active" && <section className="page-stack">
      <header className="section-heading"><div><h2>{t(lang, run.status === "completed" ? "模考结果" : "模考已中断", run.status === "completed" ? "Mock results" : "Mock interrupted")}</h2><p>{run.title}</p></div></header>
      {receipt.unavailable && <p role="status">{t(lang, "原卷或附件已不可访问，已保存的作答仍保留。", "The original paper or an attachment is unavailable. Saved responses are retained.")}</p>}
      {run.status === "interrupted" && Object.keys(run.answers).length > 0 && <details className="card">
        <summary>{t(lang, "查看已保存的作答", "View saved responses")}</summary>
        {Object.values(run.answers).filter(Boolean).map((answer, index) => <p className="mock-passage" key={index}>{answer}</p>)}
      </details>}
      {run.status === "completed" && !receipt.result && <section className="card">{!receipt.unavailable && <p>{t(lang, "已过保留期限，作答原文已清理。", "Responses have expired and were removed.")}</p>}
        {run.scores && <p>{t(lang, "客观题保留成绩", "Retained objective score")}: {Object.values(run.scores).reduce((sum, score) => sum + score.correct, 0)} / {Object.values(run.scores).reduce((sum, score) => sum + score.total, 0)}</p>}</section>}
      {receipt.result?.filter(stage => stage.key !== "preparation").map(stage => <section className="card page-stack" key={stage.key}><h3>{stageLabel(stage.key, lang)}
        {(stage.key === "listening" || stage.key === "reading") && ` · ${stage.parts.reduce((sum, item) => sum + mockScore(item, run.answers).correct, 0)}/40`}</h3>
        {stage.parts.map(item => {
          const score = mockScore(item, run.answers);
          const text = run.answers[mockField(item, responseField)] ?? "";
          return <details key={item.id}><summary>{item.title}{score.total > 0 && ` · ${score.correct}/${score.total} · ${score.wrong} ${t(lang, "答错", "incorrect")} · ${score.unanswered} ${t(lang, "漏答", "unanswered")}`}</summary>
            {score.total > 0 ? <>{item.passage && <p className="mock-passage">{item.passage}</p>}{item.audioSeconds && item.asset && <audio controls src={item.asset} />}
              {item.questions.map(question => {
              const key = mockField(item, question.id);
              return <div className="mock-review-question" key={key}><strong>{question.prompt}{run.flags.includes(key) ? " ⚑" : ""}</strong><p>{t(lang, "你的答案", "Your answer")}: {run.answers[key] || t(lang, "漏答", "Unanswered")}<br/>{t(lang, "参考答案", "Accepted answers")}: {question.answers.join(" / ")}</p>{question.explanation && <p>{question.explanation}</p>}</div>;
            })}<div className="button-row"><button className="button secondary" onClick={() => actions.openMicroTraining()}>{t(lang, "打开微训练", "Open micro training")}</button>
              {data.materials.some(material => material.id === item.id) && <button className="button secondary" disabled={!!resultBusy} onClick={() => void planReview(item.id, item.title, stage.key === "reading" ? "reading" : "listening")}>{t(lang, "安排复练", "Schedule review")}</button>}</div></> :
              <><p>{item.prompt}</p><p className="mock-passage">{text || t(lang, "没有文字作答", "No written response")}</p><p className="muted small">{stage.key === "writing" ? t(lang, "自评：任务完成、连贯衔接、词汇、语法。", "Self-check: task response, coherence, vocabulary, and grammar.") : t(lang, "自评：流利度、词汇、语法、发音。", "Self-check: fluency, vocabulary, grammar, and pronunciation.")}</p>
              {assessment[item.id] ? <section><h4>{t(lang, "AI 反馈", "AI feedback")}</h4><p>{assessment[item.id].summary}</p><ul>{assessment[item.id].priorities.map((point, index) => <li key={index}>{point}</li>)}</ul></section> :
                client && data.profile.ai_enabled && text.trim() && <button className="button secondary" disabled={!!resultBusy} onClick={() => void reviewFeedback(item.id, item.prompt, text, stage.key === "writing" ? "writing" : "speaking")}>{t(lang, "请求 AI 文字反馈", "Request AI text feedback")}</button>}
              </>}
          </details>;
        })}
      </section>)}
      {Object.entries({ ...savedClips, ...clips }).map(([stage, url]) => <div key={stage} className="card"><h3>{stageLabel(receipt.stages[Number(stage)]?.key ?? "", lang)}</h3><audio controls src={url} onError={() => { if (!clips[Number(stage)]) void loadRecordings(run.id).catch(cause => setError(cause.message)); }} />
        {client && run.status === "completed" && clips[Number(stage)] && (savedClips[Number(stage)] ? <p>{t(lang, "录音已保存", "Recording saved")}</p> : <button className="button secondary" disabled={clipBusy !== null} onClick={() => void keepRecording(Number(stage))}>{t(lang, "保存这段录音", "Keep this recording")}</button>)}
      </div>)}
      <button className="button secondary" onClick={() => actions.openMock()}>{t(lang, "返回模考列表", "Back to mock exams")}</button>
    </section>}
  </section>;
}

function readSelections(value: string): string[] {
  try { const choices = JSON.parse(value); return Array.isArray(choices) ? choices.filter(choice => typeof choice === "string") : []; }
  catch { return []; }
}

function MockListening({ stage, elapsed, lang, refresh }: { stage: MockStage; elapsed: number; lang: Language; refresh: () => Promise<void> }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [error, setError] = useState(false);
  const [volume, setVolume] = useState(1);
  const [retry, setRetry] = useState(0);
  let from = 0;
  const part = stage.parts.find(item => {
    const end = from + (item.audioSeconds ?? 0);
    if (elapsed < end) return true;
    from = end;
    return false;
  });
  const location = useRef(0);
  const source = useRef<{ id: string; url?: string } | null>(null);
  if (part && source.current?.id !== part.id) source.current = { id: part.id, url: part.asset };
  location.current = Math.max(0, elapsed - from);
  const start = () => {
    const element = audio.current;
    if (!element || !Number.isFinite(element.duration)) return;
    element.currentTime = Math.min(location.current, element.duration);
    void element.play().then(() => setError(false)).catch(() => setError(true));
  };
  useEffect(() => { if (audio.current) audio.current.volume = volume; }, [volume, part?.id]);
  if (!part) return <p role="status">{t(lang, "录音已结束，可以检查答案。", "The recording is over. Check your answers.")}</p>;
  return <section className="card mock-audio"><audio key={part.id + ":" + retry} ref={audio} src={source.current?.url} preload="auto" onLoadedMetadata={start} onError={() => setError(true)} />
    <p>{t(lang, "正在播放", "Playing")}: {part.title}</p>
    <label>{t(lang, "音量", "Volume")} <input type="range" min="0" max="1" step=".05" value={volume} onChange={event => setVolume(Number(event.target.value))} /></label>
    {error && <p role="alert">{t(lang, "当前录音未播放。恢复后将跳到当前进度。", "Audio stopped. Resuming uses the current exam position.")} <button className="button secondary" onClick={() => {
      if (audio.current?.error) void refresh().then(() => { source.current = null; setRetry(value => value + 1); }).catch(() => setError(true));
      else start();
    }}>{t(lang, "恢复播放", "Resume audio")}</button></p>}
  </section>;
}
