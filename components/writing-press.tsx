"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Undo2 } from "lucide-react";
import type { Language } from "@/lib/types";
import { draftParagraphs, reorderDraft } from "@/lib/writing-order";
import { t } from "./workspace";

export function WritingPress({ body, edit, disabled, lang }: {
  body: string; edit: (body: string) => void; disabled: boolean; lang: Language;
}) {
  const [proposal, setProposal] = useState<{ original: string; order: number[] } | null>(null);
  const [last, setLast] = useState<{ before: string; after: string } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const dragging = useRef<number | null>(null);
  const original = proposal?.original ?? body;
  const paragraphs = draftParagraphs(original);
  if (paragraphs.length < 2 && !last) return null;
  const order = proposal?.order ?? paragraphs.map((_, index) => index);
  const preview = proposal && reorderDraft(proposal.original, proposal.order);
  const stale = !!proposal && proposal.original !== body;
  function move(from: number, to: number) {
    if (disabled || stale || from === to || to < 0 || to >= order.length || from < 0 || from >= order.length) return;
    const next = [...order];
    next.splice(to, 0, next.splice(from, 1)[0]);
    setProposal({ original, order: next });
    setAnnouncement(t(lang, `已将第 ${from+1} 段移到第 ${to+1} 位，等待应用`, `Moved paragraph ${from+1} to position ${to+1}. Apply to save the order.`));
  }
  return <section className="writing-press" aria-label={t(lang, "段落排版台", "Paragraph press")}>
    <div><h4>{t(lang, "段落排版台", "Paragraph press")}</h4>
      {last && <button type="button" className="text-link" disabled={disabled || body !== last.after} onClick={() => {
        edit(last.before);
        setProposal(null);
        setLast(null);
        setAnnouncement(t(lang,"已恢复上次段落顺序","Previous paragraph order restored"));
      }}><Undo2 size={15} />{t(lang, "撤销上次重排", "Undo last reorder")}</button>}</div>
    {paragraphs.length > 1 && <ol>
      {order.map((index, position) => <li key={index} draggable={!disabled && !stale}
        onDragStart={event => {
          dragging.current = position;
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", String(position));
        }}
        onDragEnd={() => { dragging.current = null; }}
        onDragOver={event => { if (dragging.current !== null && !disabled && !stale) event.preventDefault(); }}
        onDrop={event => {
          if (dragging.current === null) return;
          event.preventDefault();
          move(dragging.current, position);
          dragging.current = null;
        }}>
        <GripVertical size={16} aria-hidden="true" /><p>{paragraphs[index].trim().slice(0, 126)}</p>
        <button type="button" disabled={disabled || stale || position === 0} aria-label={t(lang, `上移第 ${position + 1} 段`, `Move paragraph ${position + 1} up`)} onClick={() => move(position, position - 1)}><ArrowUp size={15} /></button>
        <button type="button" disabled={disabled || stale || position === order.length - 1} aria-label={t(lang, `下移第 ${position + 1} 段`, `Move paragraph ${position + 1} down`)} onClick={() => move(position, position + 1)}><ArrowDown size={15} /></button>
      </li>)}
    </ol>}
    {announcement && <p className="writing-move-status" role="status">{announcement}</p>}
    {proposal && <>
      {stale ? <p role="alert">{t(lang, "草稿已变更，请取消并基于最新内容重新排版。", "The draft changed. Cancel and reorder its latest content.")}</p>
        : <details open><summary>{t(lang, "预览重排后的全文", "Preview reordered draft")}</summary><pre>{preview}</pre></details>}
      <div className="button-row">
        <button type="button" className="button primary" disabled={stale || disabled || preview === body} onClick={() => {
          if (!preview || stale) return;
          setLast({ before: body, after: preview });
          edit(preview);
          setAnnouncement(t(lang,"段落顺序已应用到草稿","Paragraph order applied to the draft"));
          setProposal(null);
        }}>{t(lang, "应用到草稿", "Apply to draft")}</button>
        <button type="button" className="button secondary" onClick={() => setProposal(null)}>{t(lang, "取消重排", "Cancel reorder")}</button>
      </div>
    </>}
  </section>;
}
