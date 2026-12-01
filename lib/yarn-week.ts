import { nextCalendarDate } from "./learning-flow";
import { localDate } from "./study";
import type { Attempt, Skill, StudyTask, WorkspaceData } from "./types";

export const yarnSkills = ["listening", "reading", "writing", "speaking"] as const satisfies readonly Skill[];

export type YarnDay = {
  id: string;
  date: string;
  skill: Skill;
  tasks: StudyTask[];
  attempts: Attempt[];
  status: "open" | "future" | "ready" | "overdue" | "done" | "submitted";
  pending: number;
};

export function yarnWeekBounds(data: WorkspaceData, current: string) {
  const { id, timezone } = data.profile;
  function dates() {
    return [
      ...data.tasks.filter(row => row.owner_id === id && row.status !== "skipped").map(row => row.planned_date),
      ...[...data.attempts.filter(row => row.owner_id === id).map(row => row.submitted_at),
        ...(data.spellingSessions ?? []).filter(row => row.owner_id === id).map(row => row.created_at)]
        .filter(value => Number.isFinite(Date.parse(value))).map(value => localDate(new Date(value), timezone)),
    ];
  }
  const first = dates().reduce((earliest, value) => value < earliest ? value : earliest, nextCalendarDate(current, -21));
  return calendarMonday(first) ?? nextCalendarDate(current, -21);
}

export function calendarMonday(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const value = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(value.getTime()) || value.toISOString().slice(0, 10) !== date) return undefined;
  return nextCalendarDate(date, -(value.getUTCDay() + 6) % 7);
}

export function studyRouteFocus(today: string, task?: Pick<StudyTask, "planned_date" | "skill">, skill?: Skill, due = 0) {
  const validTask = task && calendarMonday(task.planned_date) ? task : undefined;
  const date = validTask?.planned_date ?? today;
  const subject = validTask?.skill ?? skill ?? (due ? "vocabulary" : "reading");
  return { node: subject === "vocabulary" ? subject : `${date}.${subject}`, week: calendarMonday(date) };
}

export function yarnWeek(data: WorkspaceData, weekStart: string, today: string) {
  const { id, timezone } = data.profile;
  const weekEnd = nextCalendarDate(weekStart, 6);
  const cutoff = today < weekEnd ? today : weekEnd;
  const previousStart = nextCalendarDate(weekStart, -7), previousCutoff = nextCalendarDate(cutoff, -7);
  const dates = Array.from({ length: 7 }, (_, offset) => nextCalendarDate(weekStart, offset));
  const tasks = data.tasks.filter(task => task.owner_id === id && task.status !== "skipped" &&
    task.planned_date >= weekStart && task.planned_date <= weekEnd);
  const history = data.attempts.flatMap(attempt => {
    if (attempt.owner_id !== id || !Number.isFinite(Date.parse(attempt.submitted_at))) return [];
    const date = localDate(new Date(attempt.submitted_at), timezone);
    return date >= previousStart && date <= cutoff ? [{ date, attempt }] : [];
  });
  const attemptsByDay = history.filter(item => item.date >= weekStart);
  const previous = history.filter(item => item.date >= previousStart && item.date <= previousCutoff);
  const mins = (rows: typeof history) => Math.ceil(rows.reduce((seconds, { attempt }) => seconds + Math.max(0, attempt.duration_seconds), 0) / 60);
  const nodes = yarnSkills.flatMap(skill => dates.map((date): YarnDay => {
    const planned = tasks.filter(task => task.skill === skill && task.planned_date === date);
    const attempts = attemptsByDay.filter(item => item.date === date && item.attempt.skill === skill)
      .map(item => item.attempt).sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
    const pending = planned.filter(task => task.status === "todo").length;
    const status = attempts.length ? "submitted" : pending ? date < today ? "overdue" : "ready"
      : planned.some(task => task.status === "done") ? "done" : date > today ? "future" : "open";
    return { id: `${date}.${skill}`, date, skill, status, tasks: planned, attempts, pending };
  }));
  const spelling = (data.spellingSessions ?? []).filter(session => {
    if (session.owner_id !== id || !Number.isFinite(Date.parse(session.created_at))) return false;
    const date = localDate(new Date(session.created_at), timezone);
    return date >= weekStart && date <= today;
  });
  return {
    weekStart, weekEnd, cutoff, today,
    nodes,
    subjects: yarnSkills.map(skill => {
      const days = nodes.filter(node => node.skill === skill);
      const planned = days.flatMap(day => day.tasks);
      const attempts = days.flatMap(day => day.attempts).sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
      const activityMask = days.reduce((mask, day, i) => day.attempts.length ? mask | 1 << i : mask, 0);
      const priorDays = new Set(previous.filter(item => item.attempt.skill === skill).map(item => item.date));
      const priorMask = dates.reduce((mask, date, i) => priorDays.has(nextCalendarDate(date, -7)) ? mask | 1 << i : mask, 0);
      return { skill, activityMask, priorMask, priorDays: priorDays.size, activeDays: days.filter(day => day.attempts.length).length, attempts, planned: planned.length,
        days, completed: planned.filter(task => task.status === "done").length,
        nextTask: planned.find(task => task.status === "todo" && task.planned_date <= today) };
    }),
    spelling: spelling.length,
    vocabularyTasks: tasks.filter(task => task.skill === "vocabulary"),
    planned: tasks.length,
    submitted: attemptsByDay.length,
    minutes: mins(attemptsByDay),
    previous: { submitted: previous.length, minutes: mins(previous), start: previousStart, end: previousCutoff },
    completed: tasks.filter(task => task.status === "done").length,
  };
}
