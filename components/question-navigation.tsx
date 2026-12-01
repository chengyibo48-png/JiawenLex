"use client";
import { Flag } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import type { Language, Question } from "@/lib/types";
import { t } from "./workspace";
import { hasQuestionAnswer, questionNumber } from "@/lib/question-progress";
import styles from "./study-visuals.module.css";

function moveQuestionFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
  const index = buttons.findIndex(button => button === event.target);
  if (index < 0) return;
  const destinations: Partial<Record<string, number>> = {
    ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: buttons.length - 1,
  };
  const next = destinations[event.key];
  if (next === undefined) return;
  event.preventDefault();
  buttons[Math.max(0, Math.min(buttons.length - 1, next))]?.focus();
}

export function QuestionNavigation({ questions, answers, flagged, current, lang, onJump }: {
  questions: Question[]; answers: Record<string, string>; flagged: string[]; current: string | null; lang: Language; onJump: (id: string) => void;
}) {
  const mobileNav = useRef<HTMLDetailsElement>(null);
  const [filter, setFilter] = useState<"all" | "unanswered" | "flagged">("all");
  const markedIds = new Set(flagged);
  const rows = questions.map((q, index) => ({
    id: q.id, number: questionNumber(q, index), done: hasQuestionAnswer(answers[q.id], q), marked: markedIds.has(q.id),
  }));
  const flaggedCount = rows.filter(row => row.marked).length;
  const answered = rows.filter(row => row.done).length;
  const visible = rows.filter(row => filter === "all" || (filter === "unanswered" ? !row.done : row.marked));
  const currentIndex = rows.findIndex(row => row.id === current);
  const nextOpen = rows.find((row, index) => index > currentIndex && !row.done) ?? rows.find(row => !row.done && row.id !== current);
  const numbers = () => <>
    <div className={`segmented ${styles.questionFilters}`} role="group" aria-label={t(lang, "筛选题号", "Filter question numbers")}>
      <button type="button" aria-pressed={filter === "all"} className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>{t(lang, "全部", "All")} {questions.length}</button>
      <button type="button" aria-pressed={filter === "unanswered"} className={filter === "unanswered" ? "active" : ""} onClick={() => setFilter("unanswered")}>{t(lang, "未答", "Unanswered")} {questions.length - answered}</button>
      <button type="button" aria-pressed={filter === "flagged"} className={filter === "flagged" ? "active" : ""} onClick={() => setFilter("flagged")}>{t(lang, "稍后", "Flagged")} {flaggedCount}</button>
    </div>
    {visible.length ? <div className="question-buttons" onKeyDown={moveQuestionFocus}>{visible.map(({ id, number, done, marked }) => (
    <button type="button" key={id} className={`question-jump ${done ? "answered" : ""} ${current === id ? "current" : ""}`}
      aria-current={current === id ? "step" : undefined}
      aria-label={`${t(lang, "第", "Question ")}${number}${t(lang, "题", "")}，${done ? t(lang, "已答", "answered") : t(lang, "未答", "unanswered")}${marked ? t(lang, "，稍后", ", flagged") : ""}`}
      onClick={() => { if (mobileNav.current) mobileNav.current.open = false; onJump(id); }}><span>{number}</span><small>{done ? t(lang, "已答", "Done") : t(lang, "未答", "Open")}</small>{marked && <Flag size={11} aria-hidden="true" />}</button>
    ))}</div> : <p className="muted small" role="status">{t(lang, "没有符合筛选的题目。", "No questions match this filter.")}</p>}
  </>;
  return <div className="question-navigation">
    <div className="question-navigation-heading"><strong>{t(lang, "答题路线", "Question route")}</strong><span>{answered}/{questions.length} {t(lang, "已答", "answered")} · {flaggedCount} {t(lang, "稍后", "flagged")}</span>
      {nextOpen && <button type="button" className="text-link" onClick={() => {
        if (mobileNav.current) mobileNav.current.open = false;
        onJump(nextOpen.id);
      }}>{t(lang, "下一道未答题", "Next unanswered")}</button>}
    </div>
    {questions.length > 0 && <div className={styles.answerMeter} role="progressbar" aria-label={t(lang, "已答题数", "Questions answered")} aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={answered}>
      <span style={{ width: `${100 * answered / questions.length}%` }} />
    </div>}
    <nav className="desktop-question-nav" aria-label={t(lang, "题号导航", "Question navigation")}>{numbers()}</nav>
    <details ref={mobileNav} className="mobile-question-nav"><summary>{t(lang, "打开题号，定位未答题", "Open question navigator")}</summary><nav aria-label={t(lang, "手机题号导航", "Mobile question navigation")}>{numbers()}</nav></details>
  </div>;
}
