"use client";

import { useState } from "react";
import { CalendarDays, ChevronRight } from "lucide-react";
import { nextCalendarDate } from "@/lib/learning-flow";
import { localDate, skillLabels } from "@/lib/study";
import type { StudyTask, WorkspaceData } from "@/lib/types";
import { t } from "./workspace";
import styles from "./study-visuals.module.css";

export function StudyWeek({ data, today, weekStart, openProgress, openReview, startTask, taskErrors }: {
  data: WorkspaceData;
  today: string;
  weekStart: string;
  openProgress?: () => void;
  openReview?: (attemptId: string) => void;
  startTask: (task: StudyTask) => void;
  taskErrors?: Record<string, string>;
}) {
  const { profile, tasks, attempts } = data;
  const lang = profile.language;
  const [date, setDate] = useState(today);
  const [metric, setMetric] = useState<"tasks" | "time">(openReview ? "time" : "tasks");
  const weekEnd = nextCalendarDate(weekStart, 6);
  const weekTasks = tasks.filter(task =>
    task.owner_id === profile.id && task.planned_date >= weekStart &&
    task.planned_date <= weekEnd && task.status !== "skipped"
  );
  const secondsByDay = new Map<string, number>();
  const recordsByDay = new Map<string, WorkspaceData["attempts"]>();
  for (const attempt of attempts) {
    if (attempt.owner_id !== profile.id) continue;
    const day = localDate(new Date(attempt.submitted_at), profile.timezone);
    if (day < weekStart || day > today) continue;
    secondsByDay.set(day, (secondsByDay.get(day) ?? 0) + attempt.duration_seconds);
    if (openReview) {
      const records = recordsByDay.get(day);
      if (records) records.push(attempt);
      else recordsByDay.set(day, [attempt]);
    }
  }

  const dayFormat = new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en", { weekday: "short", timeZone: "UTC" });
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = nextCalendarDate(weekStart, index);
    const planned = weekTasks.filter(task => task.planned_date === day);
    return {
      day,
      weekday: dayFormat.format(new Date(`${day}T12:00:00Z`)),
      tasks: planned,
      done: planned.filter(task => task.status === "done").length,
      plannedMinutes: planned.reduce((sum, task) => sum + task.minutes, 0),
      actualMinutes: Math.ceil((secondsByDay.get(day) ?? 0) / 60),
    };
  });
  const selected = days.find(day => day.day === date) ?? days.find(day => day.day === today) ?? days[0];
  const max = Math.max(1, ...days.map(day => metric === "tasks"
    ? day.tasks.length : Math.max(day.plannedMinutes, day.actualMinutes)));
  const completed = weekTasks.filter(task => task.status === "done").length;
  const actual = Math.ceil([...secondsByDay.values()].reduce((sum, seconds) => sum + seconds, 0) / 60);
  const plannedMinutes = days.reduce((sum, day) => sum + day.plannedMinutes, 0);
  const selectedRecords = recordsByDay.get(selected.day)?.sort((a, b) => b.submitted_at.localeCompare(a.submitted_at)) ?? [];

  return <section className={`card ${styles.week}`} aria-label={t(lang, "本周学习轨迹", "This week's study activity")}>
    <div className={styles.heading}>
      <div>
        <h3><CalendarDays size={18} aria-hidden="true" />{t(lang, "本周学习轨迹", "This week's study activity")}</h3>
        <p className="muted small">{t(lang,
          `${completed}/${weekTasks.length} 项已完成，已安排 ${plannedMinutes}/${Math.round(profile.weekly_hours * 60)} 分钟，已提交练习 ${actual} 分钟`,
          `${completed}/${weekTasks.length} tasks complete, ${plannedMinutes}/${Math.round(profile.weekly_hours * 60)} min planned, ${actual} min of submitted practice`
        )}</p>
      </div>
      <div className="segmented" role="group" aria-label={t(lang, "图表指标", "Chart measure")}>
        <button type="button" className={metric === "tasks" ? "active" : ""} aria-pressed={metric === "tasks"} onClick={() => setMetric("tasks")}>{t(lang, "任务", "Tasks")}</button>
        <button type="button" className={metric === "time" ? "active" : ""} aria-pressed={metric === "time"} onClick={() => setMetric("time")}>{t(lang, "时间", "Time")}</button>
      </div>
    </div>
    <div className={styles.weekGrid} role="group" aria-label={t(lang, "按天查看", "View by day")}>
      {days.map(day => {
        const filled = metric === "tasks" ? day.done : day.actualMinutes;
        const planned = metric === "tasks" ? day.tasks.length : day.plannedMinutes;
        const label = metric === "tasks" ? t(lang, `${filled}/${planned} 项完成`, `${filled}/${planned} tasks complete`)
          : t(lang, `练习 ${filled} 分钟，计划 ${planned} 分钟`, `${filled} min practised, ${planned} min planned`);
        return <button type="button" key={day.day} className={styles.day} aria-current={day.day === today ? "date" : undefined}
          aria-pressed={selected.day === day.day} aria-label={`${day.day} ${day.weekday}, ${label}`} title={label} onClick={() => setDate(day.day)}>
          <span className={styles.columns} aria-hidden="true">
            <span className={styles.planColumn} style={{ height: `${100 * planned / max}%` }} />
            <span className={styles.actualColumn} style={{ height: `${100 * filled / max}%` }} />
          </span>
          <small>{day.weekday}</small><strong>{day.day.slice(-2)}</strong>
        </button>;
      })}
    </div>
    <div className={styles.legend} aria-hidden="true"><span>{t(lang, "计划", "Planned")}</span><span>{metric === "tasks" ? t(lang, "已完成", "Completed") : t(lang, "已提交练习", "Submitted practice")}</span></div>
    <div className={styles.dayDetail}>
      <p aria-live="polite"><strong>{selected.day} · {selected.weekday}</strong><span>{metric === "tasks"
        ? t(lang, `${selected.done}/${selected.tasks.length} 项完成`, `${selected.done}/${selected.tasks.length} tasks complete`)
        : t(lang, `计划 ${selected.plannedMinutes} 分钟 · 已提交练习 ${selected.actualMinutes} 分钟`,
          `${selected.plannedMinutes} min planned · ${selected.actualMinutes} min of submitted practice`)
      }</span></p>
      {selected.tasks.length ? <ul>{selected.tasks.map(task => <li key={task.id}>
        <span className={`skill-tag skill-${task.skill}`}>{skillLabels[task.skill][lang]}</span>
        {task.status === "todo" ? <button type="button" className="text-link" onClick={() => startTask(task)}>{task.title}</button> : <span>{task.title}</span>}
        <small>{task.minutes} min</small>
        {taskErrors?.[task.id] && <span role="alert" className="error-message">{taskErrors[task.id]}</span>}
      </li>)}</ul> : <p className="muted small">{t(lang, "这天没有计划任务。", "No tasks planned for this day.")}</p>}
      {openReview && <>
        <h4>{t(lang, "当天提交", "Submitted that day")} · {selectedRecords.length}</h4>
        {selectedRecords.length ? <ul>{selectedRecords.map(record => {
          const title = data.materials.find(material => material.id === record.material_id)?.title ?? skillLabels[record.skill][lang];
          return <li key={record.id}><span className={`skill-tag skill-${record.skill}`}>{skillLabels[record.skill][lang]}</span>
            {record.purged_at ? <span>{title} · {t(lang, "历史摘要", "Summary")}</span>
              : <button type="button" className="text-link" onClick={() => openReview(record.id)}>{title}<ChevronRight size={14} /></button>}
            <small>{Math.ceil(record.duration_seconds / 60)} min</small></li>;
        })}</ul> : <p className="muted small">{t(lang, "这天没有已提交练习。", "No practice submitted that day.")}</p>}
      </>}
      {openProgress && <button type="button" className="text-action" onClick={openProgress}>{t(lang, "查看个人进度", "View progress")}<ChevronRight size={16} /></button>}
    </div>
  </section>;
}
