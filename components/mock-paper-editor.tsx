"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/supabase";
import { hasListeningAudio, practiceMaterials } from "@/lib/practice-sessions";
import type { MockKind } from "@/lib/mock-exam";
import type { Skill, WorkspaceData } from "@/lib/types";
import type { ViewActions } from "./views";
import { t } from "./workspace";

type Part = { material: string; revision: number; seconds?: number };
type Configuration = { id: string; kind: MockKind; title: string; parts: Part[]; enabled: boolean };
const slots: Record<MockKind, { skill: Skill; label: string }[]> = {
  academic: [
    ...Array.from({ length: 4 }, (_, index) => ({ skill: "listening" as const, label: `Listening Part ${index + 1}` })),
    ...Array.from({ length: 3 }, (_, index) => ({ skill: "reading" as const, label: `Reading Part ${index + 1}` })),
    { skill: "writing", label: "Writing Task 1" }, { skill: "writing", label: "Writing Task 2" },
  ],
  speaking: Array.from({ length: 3 }, (_, index) => ({ skill: "speaking", label: `Speaking Part ${index + 1}` })),
};

export function MockPaperEditor({ data, actions, saved }: { data: WorkspaceData; actions: ViewActions; saved: () => void }) {
  const lang = data.profile.language;
  const [papers, setPapers] = useState<Configuration[]>([]);
  const [editor, setEditor] = useState<Configuration | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const materials = practiceMaterials(data);
  useEffect(() => {
    let active = true;
    void apiFetch(actions.client, "/api/mock-exams?configure=1").then(result => {
      if (active) setPapers((result as { configurations: Configuration[] }).configurations);
    }).catch(cause => { if (active) setStatus(cause.message); });
    return () => { active = false; };
  }, [actions.client]);

  async function save(enabled: boolean) {
    if (!editor || busy) return;
    setBusy(true);
    setStatus("");
    try {
      const updated = { ...editor, enabled };
      await apiFetch(actions.client, "/api/mock-exams", { method: "PUT", body: JSON.stringify(updated) });
      setPapers(previous => [updated, ...previous.filter(item => item.id !== updated.id)]);
      setEditor(null);
      setStatus(enabled ? t(lang, "套卷已开放。", "Paper opened.") : t(lang, "套卷草稿已保存。", "Paper draft saved."));
      saved();
    } catch (cause) { setStatus(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }

  function newPaper(kind: MockKind) {
    setEditor({ id: crypto.randomUUID(), kind, title: "", enabled: false, parts: slots[kind].map(() => ({ material: "", revision: 1 })) });
  }

  return <details className="card"><summary>{t(lang, "管理员组卷", "Configure mock papers")}</summary>
    <p>{t(lang, "按考试顺序选择资料。开放前会核对版本、答案、使用许可和听力时长。", "Choose materials in exam order. Availability requires checked versions, answer keys, rights and listening duration.")}</p>
    {status && <p role="status">{status}</p>}
    <div className="button-row"><button className="button secondary" disabled={busy} onClick={() => newPaper("academic")}>{t(lang, "新建听读写套卷", "New Academic paper")}</button>
      <button className="button secondary" disabled={busy} onClick={() => newPaper("speaking")}>{t(lang, "新建口语套卷", "New Speaking paper")}</button></div>
    {papers.map(paper => <p key={paper.id}><button className="text-link" disabled={busy} onClick={() => setEditor(paper)}>{paper.title} · {paper.enabled ? t(lang, "已开放", "Open") : t(lang, "草稿", "Draft")}</button></p>)}
    {editor && <form className="page-stack" onSubmit={event => { event.preventDefault(); void save(false); }}>
      <label>{t(lang, "套卷名称", "Paper title")}<input required maxLength={200} value={editor.title} onChange={event => setEditor({ ...editor, title: event.target.value })}/></label>
      {slots[editor.kind].map(({ skill, label }, index) => {
        const part = editor.parts[index];
        const eligible = materials.filter(item => item.skill === skill && (skill !== "listening" || hasListeningAudio(item)) && (!item.training_kind || item.training_kind === "none"));
        const revisionValue = part?.material ? part.material + ":" + part.revision : "";
        return <div key={label} className="button-row"><label>{label}<select required value={revisionValue} onChange={event => {
          const selected = eligible.find(item => item.id + ":" + (item.revision ?? 1) === event.target.value);
          setEditor({ ...editor, parts: editor.parts.map((item, itemIndex) => itemIndex === index
            ? { ...item, material: selected?.id ?? "", revision: selected?.revision ?? 1 } : item) });
        }}><option value="">{t(lang, "选择资料", "Choose material")}</option>
          {revisionValue && !eligible.some(item => item.id + ":" + (item.revision ?? 1) === revisionValue) && <option value={revisionValue}>{t(lang, "版本需重新选择", "Select a current version")}</option>}
          {eligible.map(item => <option key={item.id} value={item.id + ":" + (item.revision ?? 1)}>{item.title} · v{item.revision ?? 1}</option>)}
        </select></label>
          {skill === "listening" && <label>{t(lang, "录音秒数", "Audio duration in seconds")}<input type="number" min={1} max={1800} required value={part?.seconds ?? ""} onChange={event => setEditor({ ...editor, parts: editor.parts.map((item, itemIndex) => itemIndex === index ? { ...item, seconds: Number(event.target.value) || undefined } : item) })}/></label>}
        </div>;
      })}
      <div className="button-row"><button className="button secondary" type="submit" disabled={busy || !editor.title.trim() || editor.parts.some(part => !part.material)}>{editor.enabled ? t(lang, "保存并关闭开考", "Save and close paper") : t(lang, "保存草稿", "Save draft")}</button>
        <button className="button primary" type="button" disabled={busy || !editor.title.trim() || editor.parts.some(part => !part.material)} onClick={() => void save(true)}>{t(lang, "核对并开放", "Validate and open")}</button></div>
    </form>}
  </details>;
}
