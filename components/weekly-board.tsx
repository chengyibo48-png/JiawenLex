"use client";

import { useRef, useState } from "react";
import { ArrowRight, CalendarClock, GripVertical } from "lucide-react";
import { nextCalendarDate } from "@/lib/learning-flow";
import { skillLabels } from "@/lib/study";
import type { Language, StudyTask } from "@/lib/types";
import { Modal } from "./modal";
import { t } from "./workspace";

export function WeeklyBoard({ tasks, week, today, lang, busy, openTask, moveTask }: {
  tasks: StudyTask[];
  week: string;
  today: string;
  lang: Language;
  busy: boolean;
  openTask: (task: StudyTask) => void;
  moveTask: (task: StudyTask, date: string) => Promise<boolean>;
}) {
  const [proposal, setProposal] = useState<{ task: StudyTask; date: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [moveFailed, setMoveFailed] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const drag = useRef<StudyTask | null>(null);
  const saveLock = useRef(false);
  const format = new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en", { weekday: "short", timeZone: "UTC" });
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = nextCalendarDate(week, index);
    const rows = tasks.filter(task => task.planned_date === date);
    return { date, name: format.format(new Date(`${date}T12:00:00Z`)), rows, minutes: rows.reduce((sum, task) => sum + (task.status === "skipped" ? 0 : task.minutes), 0) };
  });
  const current = proposal && tasks.find(task => task.id === proposal.task.id);
  const stale = !!proposal && (!current || current.status !== "todo" || current.planned_date !== proposal.task.planned_date);
  const from = days.find(day => day.date === proposal?.task.planned_date);
  const to = days.find(day => day.date === proposal?.date);

  async function confirm() {
    if (!proposal || stale || !to || !from || to.date === from.date || saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    setMoveFailed(false);
    try {
      if (await moveTask(proposal.task, to.date)) setProposal(null);
      else setMoveFailed(true);
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  return <section className="card weekly-board" aria-label={t(lang, "可拖放周历", "Draggable weekly calendar")}>
    <div className="card-top"><h3>{t(lang, "本周日历", "This week’s calendar")}</h3>
      <span className="muted small">{t(lang, "拖动待办，或选择移至日期。", "Drag a task or choose a date.")}</span>
    </div>
    <div className="weekly-board-grid">
      {days.map(day => <section key={day.date} className="weekly-board-day" data-target={target === day.date} data-date={day.date}
        onDragOver={event => {
          if (!drag.current || busy || drag.current.planned_date === day.date) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setTarget(day.date);
        }}
        onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setTarget(previous => previous === day.date ? null : previous); }}
        onDrop={event => {
          const task = drag.current;
          if (!task) return;
          event.preventDefault();
          setTarget(null);
          drag.current = null;
          if (!busy && task.planned_date !== day.date) { setMoveFailed(false); setProposal({ task, date: day.date }); }
        }}>
        <div className="weekly-board-date" aria-current={day.date === today ? "date" : undefined}><strong>{day.name} <time dateTime={day.date}>{day.date.slice(5)}</time></strong><small>
          {target === day.date && drag.current ? `${day.minutes} → ${day.minutes + drag.current.minutes} min` : `${day.minutes} min`}
        </small></div>
        <div className="weekly-board-cards">
          {day.rows.map(task => <article className="weekly-board-task" key={task.id} data-status={task.status} draggable={!busy && task.status === "todo"}
            onDragStart={event => {
              drag.current = task;
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", task.id);
            }}
            onDragEnd={() => { drag.current = null; setTarget(null); }}>
            <span className={`skill-tag skill-${task.skill}`}>{skillLabels[task.skill][lang]}</span>
            {task.status === "todo" ? <button type="button" className="weekly-board-task-open" onClick={() => openTask(task)}>{task.title}<ArrowRight size={13} aria-hidden="true" /></button>
              : <strong>{task.title}</strong>}
            <div><small>{task.minutes} min{task.status === "done" ? t(lang, " · 完成", " · Done") : task.status === "skipped" ? t(lang, " · 跳过", " · Skipped") : ""}</small>
              {task.status === "todo" && <button className="weekly-board-move" type="button" disabled={busy}
                aria-label={t(lang, `移至日期 · ${task.title}`, `Move to date · ${task.title}`)}
                title={t(lang, "移至日期", "Move to date")} onClick={() => { setMoveFailed(false); setProposal({ task, date: task.planned_date }); }}><GripVertical size={17} /></button>}
            </div>
          </article>)}
        </div>
      </section>)}
    </div>
    {proposal && <Modal label={t(lang, "确认任务改期", "Confirm reschedule")} busy={saving} onClose={() => setProposal(null)}>
      <h3><CalendarClock size={19} aria-hidden="true" /> {t(lang, "任务改期", "Reschedule task")}</h3>
      <p>{proposal.task.title} · {proposal.task.minutes} min</p>
      <label>{t(lang, "移至日期", "Move to date")}<select value={proposal.date} disabled={saving || stale} data-modal-initial-focus
        onChange={event => setProposal({ ...proposal, date: event.target.value })}>
        {days.map(day => <option key={day.date} value={day.date}>{day.date} · {day.name}</option>)}
      </select></label>
      {!stale && from && to && from.date !== to.date && <div className="weekly-move-diff" aria-live="polite">
        <p><strong>{from.name}</strong> {from.minutes} → {from.minutes - proposal.task.minutes} min</p>
        <p><strong>{to.name}</strong> {to.minutes} → {to.minutes + proposal.task.minutes} min</p>
      </div>}
      {stale && <p role="alert">{t(lang, "任务已变更，请关闭并选择最新任务。", "This task changed. Close and select the latest task.")}</p>}
      {!stale && moveFailed && <p role="alert">{t(lang, "改期未保存，可以重试或查看最新计划。", "The move was not saved. Retry or check the latest plan.")}</p>}
      <div className="button-row">
        <button type="button" className="button primary" onClick={() => void confirm()} disabled={stale || saving || busy || from?.date === to?.date}>{saving ? t(lang, "保存中…", "Saving…") : t(lang, "确认改期", "Confirm move")}</button>
        <button type="button" className="button secondary" disabled={saving} onClick={() => setProposal(null)}>{t(lang, "取消", "Cancel")}</button>
      </div>
    </Modal>}
  </section>;
}
