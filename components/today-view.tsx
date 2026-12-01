"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, BookOpen, CalendarDays, Check, CheckCircle2, ChevronRight, Clock3, Sparkles } from "lucide-react";
import { answeredCount } from "@/lib/practice-sessions";
import { daysUntil, countDueWords, localDate, skillLabels, startOfWeek } from "@/lib/study";
import type { StudyTask, WorkspaceData } from "@/lib/types";
import type { WorkspaceLocation, YarnStage } from "@/lib/workspace-location";
import { calendarMonday, studyRouteFocus, yarnWeek, yarnWeekBounds } from "@/lib/yarn-week";
import { nextCalendarDate } from "@/lib/learning-flow";
import type { ViewActions } from "./views";
import { t } from "./workspace";
import { learningResumes } from "@/lib/learning-resume";
import { StudyWeek } from "./study-week";
import { studyRoomNames, type StudyStationDetail } from "./study-map-stations";
import { campusStations } from "./yarn-shapes";
import { YarnMap } from "./yarn-map";
import { WeatherWidget } from "./weather-widget";
import { startStudyTask, taskActionLabel, taskSavedAttempt } from "./study-task-action";
import styles from "./study-visuals.module.css";

export function TodayView({ data, actions, route, onLocation, navigationRevision }: {
  data: WorkspaceData; actions: ViewActions; route: WorkspaceLocation; onLocation: (location: WorkspaceLocation, replace?: boolean) => void;
  navigationRevision: number;
}) {
  const { profile, tasks, attempts, words } = data, lang = profile.language;
  const room = route.room ?? null;
  const remembered = useRef({ node: route.node, week: route.week });
  const [, refreshDay] = useState("");
  useEffect(() => {
    const tick = () => refreshDay(localDate(new Date(), profile.timezone));
    const timer = window.setInterval(tick, 60000);
    window.addEventListener("focus", tick);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", tick); };
  }, [profile.timezone]);
  useEffect(() => { if (route.stage === "garden") remembered.current = { node: route.node, week: route.week }; }, [route.node, route.stage, route.week]);
  const now = new Date();
  const today = localDate(now, profile.timezone);
  const [showAll, setShowAll] = useState(false);
  const [savingTasks, setSavingTasks] = useState<string[]>([]);
  const [taskErrors, setTaskErrors] = useState<Record<string, string>>({});
  const taskLocks = useRef(new Set<string>());
  const [showResumes, setShowResumes] = useState(false);
  const pending = tasks.filter((task) => task.owner_id === profile.id && task.planned_date === today && task.status === "todo").sort((a, b) => a.created_at.localeCompare(b.created_at));
  const backlog = tasks.filter((task) => task.owner_id === profile.id && task.planned_date < today && task.status === "todo").sort((a, b) => b.planned_date.localeCompare(a.planned_date));
  const weekStart = startOfWeek(now, profile.timezone);
  const hasWeeklyTasks = tasks.some(task => task.owner_id === profile.id && task.week_start === weekStart && task.status !== "skipped");
  const due = data.wordsLoaded === false ? (data.wordDueCount ?? 0) : countDueWords(words), days = daysUntil(profile.target_date, profile.timezone);
  const oldestWeek = yarnWeekBounds(data, weekStart);
  const requestedWeek = route.week && calendarMonday(route.week);
  const selectedWeek = requestedWeek === route.week && requestedWeek && requestedWeek >= oldestWeek && requestedWeek <= weekStart ? requestedWeek : weekStart;
  const weekParam = selectedWeek === weekStart ? undefined : selectedWeek;
  const timeline = yarnWeek(data, selectedWeek, today);
  const validNode = (node?: string) => node === "vocabulary" || timeline.nodes.some(item => item.id === node) ? node : undefined;
  function showStage(stage: YarnStage, node?: string, destinationWeek?: string) {
    const week = destinationWeek ? (destinationWeek === weekStart ? undefined : destinationWeek) : weekParam;
    const rememberedNode = remembered.current.week === week ? remembered.current.node : undefined;
    const chosen = stage === "garden" ? node ?? validNode(rememberedNode) : undefined;
    onLocation({ view: "today", stage: stage === "ball" ? undefined : stage, week, node: chosen });
  }
  const resumes = learningResumes(data, actions.sessions.sessions);
  const [resume, ...otherResumes] = resumes;
  const openResume = (entry: typeof resume) => actions.openPractice(entry.material.id, entry.material.skill, entry.task?.id);
  function resumeDescription(entry: typeof resume) {
    const status = entry.session ? actions.sessions.status(entry.material.id) : entry.local ? "local" : "saved";
    const description = status === "saved" ? t(lang, "已保存", "Saved") : status === "conflict"
      ? t(lang, "有版本冲突，输入已保留", "Conflict; input retained")
      : t(lang, "本机暂存或等待同步", "Saved on this device or awaiting sync");
    const progress = entry.session
      ? `${answeredCount(entry.session, entry.material)}/${entry.session.state.questionIds.length} ${t(lang, "已答", "answered")}`
      : `${entry.draft!.body.trim().split(/\s+/).length} ${t(lang, "词", "words")}`;
    return [t(lang, skillLabels[entry.material.skill].zh, skillLabels[entry.material.skill].en), progress, description, entry.task?.title].filter(Boolean).join(" · ");
  }
  const taskAttempt = (task: StudyTask) => taskSavedAttempt(task, data);
  const start = (task: StudyTask) => {
    const error = startStudyTask(task, data, actions);
    setTaskErrors(errors => ({ ...errors, [task.id]: error }));
  };
  async function updateTask(task: StudyTask, patch: Partial<StudyTask>) {
    if (taskLocks.current.has(task.id) || task.status !== "todo") return;
    if (patch.planned_date === task.planned_date && patch.status === undefined) return;
    taskLocks.current.add(task.id);
    setSavingTasks(ids => [...ids, task.id]);
    setTaskErrors(errors => ({ ...errors, [task.id]: "" }));
    try {
      const row = { ...task, ...patch };
      if (actions.client) {
        const { data: changed, error } = await actions.client.from("study_tasks").update(patch).eq("id", task.id).eq("owner_id", profile.id).eq("status", "todo").eq("planned_date", task.planned_date).select("*");
        if (error) throw error;
        if (changed?.[0] && actions.acceptTask) actions.acceptTask(changed[0] as StudyTask);
        else await actions.refresh();
        if (!changed?.length) { actions.notify(t(lang, "任务已在其他页面变化，请查看最新状态。", "This task changed elsewhere. Check its latest status.")); return; }
      } else await actions.upsert("study_tasks", "tasks", row);
      actions.notify(t(lang, patch.status === "done" ? "任务已完成" : "任务已改期", patch.status === "done" ? "Task completed" : "Task rescheduled"));
    } catch (error) { setTaskErrors(errors => ({ ...errors, [task.id]: error instanceof Error ? error.message : t(lang, "任务未保存，请重试", "Task was not saved. Retry.") })); }
    finally { taskLocks.current.delete(task.id); setSavingTasks(ids => ids.filter(id => id !== task.id)); }
  }
  function taskRow(task: StudyTask) {
    const actionLabel = taskActionLabel(task, data, resumes);
    return <div className="task-row" key={task.id}>
      <button disabled={savingTasks.includes(task.id)} className="check-button" aria-label={t(lang, `完成任务：${task.title}`, `Complete: ${task.title}`)} onClick={() => void updateTask(task, { status: "done" })}><Check size={16} /></button>
      <div className="task-copy"><div><span className={`skill-tag skill-${task.skill}`}>{t(lang, skillLabels[task.skill].zh, skillLabels[task.skill].en)}</span><span className="task-minutes"><Clock3 size={13} />{task.minutes} min</span></div><strong>{task.title}</strong><small>{task.planned_date < today ? `${t(lang, "原计划", "Originally")} ${task.planned_date}` : task.rationale}</small>{taskErrors[task.id] && <p className="error-message" role="alert">{taskErrors[task.id]}</p>}{savingTasks.includes(task.id) && <small role="status">{t(lang,"正在保存…","Saving…")}</small>}</div>
      <div className="today-task-actions"><button className="task-open" title={actionLabel} aria-label={`${actionLabel} · ${task.title}`} onClick={() => start(task)}><ArrowRight size={18} /></button><label className="task-reschedule">{t(lang, "改期", "Move")}<input type="date" aria-label={t(lang, `改期：${task.title}`, `Reschedule: ${task.title}`)} value={task.planned_date} disabled={savingTasks.includes(task.id)} onChange={(e) => { if (e.target.value) void updateTask(task, { planned_date: e.target.value, week_start: calendarMonday(e.target.value) ?? weekStart }); }} /></label></div>
    </div>;
  }
  const primary = pending.find(task => !taskAttempt(task)) ?? backlog.find(task => !taskAttempt(task));
  const openWords = () => (actions.openVocabularyReview ?? (() => actions.setView("vocabulary")))();
  const weekAttempts = attempts.filter(attempt => {
    if (attempt.owner_id !== profile.id || !Number.isFinite(Date.parse(attempt.submitted_at))) return false;
    const date = localDate(new Date(attempt.submitted_at), profile.timezone);
    return date >= weekStart && date <= today;
  });
  const mapDetails: StudyStationDetail[] = campusStations.map(({ id }) => {
    const submitted = weekAttempts.filter(attempt => attempt.skill === id).length;
    if (id === "vocabulary") return {
      id, submitted: (data.spellingSessions ?? []).filter(session =>
        session.owner_id === profile.id && Number.isFinite(Date.parse(session.created_at)) &&
          localDate(new Date(session.created_at), profile.timezone) >= weekStart && localDate(new Date(session.created_at), profile.timezone) <= today
      ).length,
      state: due ? "ready" : "open",
      title: due ? t(lang, `${due} 个词到期`, `${due} words due`) : t(lang, "查看词汇复习", "View vocabulary review"),
      summary: t(lang, "回忆、核对释义，再确认熟悉度。", "Recall the word, check its meaning and confirm."),
      actionLabel: t(lang, "打开词汇", "Open vocabulary"), open: openWords,
    };
    const draft = resumes.find(entry => entry.material.skill === id);
    const available = [...pending, ...backlog].filter(entry => entry.skill === id);
    const task = available.find(entry => !taskAttempt(entry)) ?? available[0];
    const open = () => draft ? openResume(draft) : task ? start(task) : actions.openPractice(null, id);
    return {
      id, submitted, open,
      overdue: Boolean(!draft && task && task.planned_date < today && !taskAttempt(task)),
      state: draft || (task && !taskAttempt(task)) ? "ready" : submitted || tasks.some(candidate =>
        candidate.owner_id === profile.id && candidate.week_start === weekStart && candidate.skill === id && candidate.status === "done"
      ) ? "done" : "open",
      title: draft?.material.title ?? task?.title ?? t(lang, `${skillLabels[id].zh}题库`, `${skillLabels[id].en} practice sets`),
      summary: draft ? resumeDescription(draft) : task ? taskErrors[task.id] || `${task.minutes} min · ${task.rationale}` : t(lang, "选择题组开始一轮练习。", "Choose a set to start a session."),
      actionLabel: draft ? t(lang, "继续作答", "Resume practice") : task ? taskActionLabel(task, data, resumes) : t(lang, "选择题组", "Choose a set"),
    };
  });
  const activeRoom = mapDetails.find(detail => detail.id === room);
  const focus = studyRouteFocus(today, resume ? resume.task : primary, resume?.material.skill, due);
  return <div className="page-stack">
    <section className="route-hero town-hero yarn-hero" data-in-room={!!room}>
      <div className="route-hero-copy">
        <div className="route-hero-date"><CalendarDays size={16} aria-hidden="true" />{today}{days !== null && <span>{t(lang, `距考试 ${days} 天`, `${days} days to exam`)}</span>}</div>
        <h2>{room ? studyRoomNames[room][lang] : t(lang, "备考档案", "Study folio")}</h2>
        {activeRoom ? <div className="route-next town-room-note">
          <span>{t(lang, "下一步", "Next up")}</span>
          <h3>{activeRoom.title}</h3>
          <p>{activeRoom.summary}</p>
        </div> : <div className="route-next">
          <span>{resume ? t(lang, "继续上次", "Pick up where you left off") : primary ? t(lang, "今日主任务", "Today's focus") : t(lang, "下一步", "Your next step")}</span>
          <h3>{resume?.material.title ?? primary?.title ?? (due ? t(lang, `复习 ${due} 个到期词汇`, `Review ${due} due words`) : t(lang, "为今天选一组练习", "Choose a practice set"))}</h3>
          {(resume || primary) && <p>{resume ? resumeDescription(resume) : `${primary!.minutes} min · ${primary!.rationale}`}</p>}
          {primary && taskErrors[primary.id] && <p role="alert">{taskErrors[primary.id]}</p>}
          <button className="button route-action" type="button" onClick={() => resume ? openResume(resume) : primary ? start(primary) : due ? openWords() : actions.setView("practice")}>{resume ? t(lang, "继续作答", "Resume practice") : t(lang, "开始学习", "Start studying")}<ArrowRight size={18} /></button>
        </div>}
      </div>
      <YarnMap key={profile.id} lang={lang} dark={profile.theme === "dark"} stage={route.stage ?? "ball"} room={room} roomOrigin={route.origin}
        navigationRevision={navigationRevision}
        node={validNode(route.node)} week={timeline} due={due} materials={data.materials} onStage={showStage}
        todayNode={resume || primary || due ? focus.node : undefined} targetWeek={focus.week} training={mapDetails}
        recommendationTitle={resume?.material.title ?? primary?.title ?? (due ? t(lang, `复习 ${due} 个到期词汇`, `Review ${due} due words`) : undefined)}
        canGoBack={selectedWeek > oldestWeek} canGoForward={selectedWeek < weekStart} subject={route.subject}
        onSubject={subject => onLocation({ view: "today", stage: "cap", week: weekParam, subject }, true)}
        onWeek={delta => {
          const date = delta === 0 ? weekStart : nextCalendarDate(selectedWeek, delta * 7);
          if (date >= oldestWeek && date <= weekStart) onLocation({ view: "today", stage: route.stage, week: date === weekStart ? undefined : date, subject: route.subject });
        }}
        onNode={node => { remembered.current = { node, week: weekParam }; onLocation({ view: "today", stage: "garden", week: weekParam, node }, true); }}
        openRoom={room => onLocation(route.stage === "garden" ? { view: "today", room, origin: "garden", week: weekParam, node: validNode(route.node) } : { view: "today", room })}
        closeRoom={() => onLocation(route.origin === "garden" ? { view: "today", stage: "garden", week: route.week, node: route.node } : { view: "today" })}
        startTask={start} taskErrors={taskErrors} describeTask={task => taskActionLabel(task, data, resumes)} openPractice={skill => actions.openPractice(null, skill)}
        openReview={actions.openReview} openWords={openWords} openProgress={() => actions.setView("progress")} />
    </section>
    {otherResumes.length > 0 && <section className="card resume-card"><div className="card-top"><h3>{t(lang,"其他未完成练习","Other unfinished practice")}</h3><span className="round-count">{otherResumes.length}</span></div><div className="resume-list">{(showResumes ? otherResumes : otherResumes.slice(0,3)).map(entry =>
      <button key={entry.material.id} className="resume-entry" onClick={() => openResume(entry)}><BookOpen size={20}/><span><strong>{entry.material.title}</strong><small>{resumeDescription(entry)}</small></span><ArrowRight size={18}/></button>
    )}</div>{otherResumes.length>3 && <button className="text-action" aria-expanded={showResumes} onClick={()=>setShowResumes(!showResumes)}>{showResumes?t(lang,"收起","Show less"):t(lang,"更多继续练习","More sessions")}</button>}</section>}
    <div className="dashboard-grid">
      <section className="card task-card"><div className="card-top"><h3>{t(lang, "今日任务", "Today's tasks")}</h3><span className="round-count">{pending.length}</span></div>
        {pending.length ? <><div className="task-list">{(showAll ? pending : pending.slice(0, 3)).map(taskRow)}</div>{pending.length > 3 && <button className="text-action" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>{showAll ? t(lang, "收起", "Show less") : t(lang, `查看全部 ${pending.length} 项`, `Show all ${pending.length} tasks`)}</button>}</> : <div className="empty-inline"><CheckCircle2 size={28} /><strong>{t(lang, hasWeeklyTasks ? "今天没有待完成任务" : "先安排第一周的学习", hasWeeklyTasks ? "No tasks due today" : "Plan your first study week")}</strong><p>{t(lang, "可以复习词汇，或选择一组练习。", "Review words or choose a practice set.")}</p></div>}
        {backlog.length > 0 && <details className="task-backlog"><summary>{t(lang, "积压任务", "Earlier tasks")} ({backlog.length})<span>{t(lang, "展开后可改期", "Expand to reschedule")}</span></summary><div className="task-list">{backlog.map(taskRow)}</div></details>}
        <button className="text-action" onClick={() => actions.setView("plan")}>{t(lang, "查看本周计划", "View weekly plan")}<ChevronRight size={16} /></button>
      </section>
      <div className={`dashboard-side ${styles.quickSide}`}>
        <section className="card quick-stats"><div><span className="stat-icon"><BookOpen size={19} /></span><div><strong>{due}</strong><button className="text-link" onClick={openWords}>{t(lang, `复习 ${due} 个词`, `Review ${due} words`)}</button></div></div><div><span className="stat-icon"><CalendarDays size={19} /></span><div><strong>{days ?? "—"}</strong><small>{t(lang, "距离考试天数", "days to exam")}</small></div></div><div><span className="stat-icon"><Sparkles size={19} /></span><div><strong>{attempts.filter((a) => a.owner_id === profile.id).length}</strong><small>{t(lang, "累计练习记录", "practice sessions")}</small></div></div><WeatherWidget key={profile.id} userId={profile.id} language={lang}/></section></div>
    </div>
    <StudyWeek data={data} today={today} weekStart={weekStart} openProgress={() => actions.setView("progress")} startTask={start} taskErrors={taskErrors} />
  </div>;
}
