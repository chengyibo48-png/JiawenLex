"use client";
import { useId, useMemo, useState } from "react";
import type { Attempt, WorkspaceData } from "@/lib/types";
import { kindLabel, type LearningKind } from "@/lib/review";
import { localDate, skillLabels } from "@/lib/study";
import { nextCalendarDate } from "@/lib/learning-flow";
import type { ViewActions } from "./views";
import { t } from "./workspace";
import styles from "./study-visuals.module.css";

const cohorts = ["first", "repeat", "review", "legacy"] as const satisfies readonly LearningKind[];
type Cohort = typeof cohorts[number];
const periods = [7, 14, 30, 0] as const;
type TypeStat = {
  skill: "reading" | "listening";
  type: string;
  samples: number;
  count: number;
  correct: number;
  seconds: number;
};

function typeStats(attempts: Attempt[]) {
  const groups = new Map<string, TypeStat>();
  for (const attempt of attempts) {
    if ((attempt.skill !== "reading" && attempt.skill !== "listening") || !attempt.question_count) continue;
    for (const stat of attempt.question_stats ?? []) {
      if (stat.count <= 0 || stat.type === "listening_text" || stat.type === "vocabulary") continue;
      const key = `${attempt.skill}:${stat.type}`;
      const row = groups.get(key) ?? { skill: attempt.skill, type: stat.type, samples: 0, count: 0, correct: 0, seconds: 0 };
      row.samples++;
      row.count += stat.count;
      row.correct += stat.correct;
      row.seconds += (attempt.duration_seconds * stat.count) / attempt.question_count;
      groups.set(key, row);
    }
  }
  return groups;
}

export function LearningInsights({ data, openPractice }: { data: WorkspaceData; openPractice: ViewActions["openPractice"] }) {
  const { language: lang, id: ownerId } = data.profile;
  const [perspective, setPerspective] = useState<Cohort>("first");
  const [compare, setCompare] = useState(false);
  const [divider, setDivider] = useState(50);
  const [period, setPeriod] = useState(3);
  const [comparison, setComparison] = useState<Cohort>("repeat");
  const compareId = useId();
  const today = localDate(new Date(), data.profile.timezone);
  const from = periods[period] ? nextCalendarDate(today, 1 - periods[period]) : "";
  const objective = useMemo(() => data.attempts.filter(attempt =>
    attempt.owner_id === ownerId &&
    (!from || localDate(new Date(attempt.submitted_at), data.profile.timezone) >= from) &&
    (attempt.skill === "reading" || attempt.skill === "listening") &&
    !(attempt.question_stats?.length && attempt.question_stats.every(row => ["listening_text", "vocabulary"].includes(row.type)))
  ), [data.attempts, data.profile.timezone, from, ownerId]);
  const grouped = useMemo(() => cohorts.map(kind => ({
    kind,
    attempts: objective.filter(attempt => (attempt.learning_kind ?? "legacy") === kind),
  })).map(group => ({ ...group, stats: typeStats(group.attempts) })), [objective]);
  const primary = grouped.find(group => group.kind === perspective)!;
  const secondary = compare ? grouped.find(group => group.kind === comparison && group.kind !== perspective)
    ?? grouped.find(group => group.kind !== perspective) : undefined;
  const series = secondary ? [primary, secondary] : [primary];
  const keys = [...new Set(series.flatMap(group => [...group.stats.keys()]))];
  const intensive = objective.filter(attempt => attempt.learning_kind === "intensive");
  const spelling = data.spellingSessions ?? [];

  function renderSeries(group: typeof primary, key: string, index: number) {
    const stat = group.stats.get(key);
    const enough = stat && stat.samples >= 2 && stat.count >= 10;
    const accuracy = enough ? Math.round((stat.correct / stat.count) * 100) : null;
    return <div className={styles.series} key={group.kind}>
      <span>{kindLabel(group.kind, lang)}</span>
      {accuracy === null ? <small>{stat ? t(lang, "继续练习以积累数据", "More practice needed") : t(lang, "无样本", "No samples")}</small>
        : <span className={`${styles.track} ${index ? styles.secondaryTrack : ""}`} aria-hidden="true"><i style={{ width: `${accuracy}%` }} /></span>}
      <span>{accuracy === null ? "—" : `${accuracy}%`}</span>
    </div>;
  }

  return (
    <>
      <section className="card learning-insights">
        <div className={styles.heading}>
          <div>
            <h3>{t(lang, "首次表现与复习表现", "First attempts and review")}</h3>
            <p className="muted small">{t(lang,
              "对照不同练习模式下的题型正确率。每种模式至少需要 2 次练习、10 道同题型题目。",
              "Compare accuracy by question type. Each cohort needs at least 2 attempts and 10 questions of that type."
            )}</p>
          </div>
        </div>
        <label className="town-progress-window">
          <span>{t(lang, "统计时间窗", "Time window")} · {periods[period] ? t(lang, `近 ${periods[period]} 天`, `Last ${periods[period]} days`) : t(lang, "全部时间", "All time")}</span>
          <input type="range" min={0} max={3} step={1} value={period}
            aria-valuetext={periods[period] ? t(lang, `近 ${periods[period]} 天`, `Last ${periods[period]} days`) : t(lang, "全部时间", "All time")}
            onChange={event => setPeriod(event.target.valueAsNumber)} />
          <span className="town-window-ticks" aria-hidden="true">{periods.map(days => <small key={days}>{days || t(lang, "全部", "All")}</small>)}</span>
        </label>
        <div className="insight-perspectives" role="group" aria-label={t(lang, "练习模式", "Practice cohort")}>
          {grouped.map(group => <button key={group.kind} type="button" aria-pressed={perspective === group.kind}
            className={perspective === group.kind ? "active" : ""} onClick={() => setPerspective(group.kind)}>
            <span>{kindLabel(group.kind, lang)}</span><strong>{group.attempts.length}</strong>
          </button>)}
        </div>
        <div className={styles.compareControls}>
          <button type="button" className="button secondary" aria-expanded={compare} aria-controls={compareId}
            onClick={() => setCompare(!compare)}>
            {compare ? t(lang, "收起对照", "Hide comparison") : t(lang, "并排对照", "Compare cohorts")}
          </button>
          <div id={compareId} hidden={!secondary}>{secondary && <label>{t(lang, "对照模式", "Comparison cohort")}
            <select value={secondary.kind} onChange={event => setComparison(event.target.value as Cohort)}>
              {cohorts.filter(kind => kind !== perspective).map(kind => <option key={kind} value={kind}>{kindLabel(kind, lang)}</option>)}
            </select>
          </label>}</div>
        </div>
        {secondary && <label className="route-compare-divider">
          {t(lang, "拖动调整两组的对照空间", "Drag to divide the comparison")}
          <input type="range" min={32} max={68} value={divider}
            aria-valuetext={`${kindLabel(primary.kind, lang)} ${divider}% · ${kindLabel(secondary.kind, lang)} ${100 - divider}%`}
            onChange={event => setDivider(event.target.valueAsNumber)} />
        </label>}
        <p className="muted small" aria-live="polite">
          {series.map(group => {
            const count = group.attempts.reduce((sum, attempt) => sum + (attempt.question_count ?? 0), 0);
            return `${kindLabel(group.kind, lang)} ${t(lang, `${group.attempts.length} 次 / ${count} 题`, `${group.attempts.length} attempts / ${count} questions`)}`;
          }).join(" · ")}
        </p>
        {keys.length ? <div className={styles.insightRows}>
          {keys.map(key => {
            const row = primary.stats.get(key) ?? secondary!.stats.get(key)!;
            return <article className={styles.insightRow} key={key}>
              <strong>{skillLabels[row.skill][lang]} · {row.type}</strong>
              <div className={secondary ? "route-compare-pair" : undefined} style={secondary ? { gridTemplateColumns: `minmax(0, ${divider}fr) minmax(0, ${100 - divider}fr)` } : undefined}>
                {series.map((group, index) => renderSeries(group, key, index))}
              </div>
              <details>
                <summary aria-label={t(lang, `查看${skillLabels[row.skill][lang]} ${row.type} 的样本明细`, `Sample details for ${skillLabels[row.skill][lang]} ${row.type}`)}>{t(lang, "样本明细", "Sample details")}</summary>
                <div className={styles.insightDetail}>
                  {series.map(group => {
                    const stat = group.stats.get(key);
                    return <p className="small" key={group.kind}>{kindLabel(group.kind, lang)} · {stat
                      ? t(lang, `${stat.samples} 次 / ${stat.count} 题`, `${stat.samples} attempts / ${stat.count} questions`)
                      : t(lang, "无样本", "No samples")}
                      {stat && stat.samples >= 2 && stat.count >= 10 && ` · ${Math.round(stat.seconds / stat.count)} ${t(lang, "秒/题（按题组用时分摊）", "s/question (estimated from set duration)")}`}
                    </p>;
                  })}
                  <button type="button" className="text-action" onClick={() => openPractice(null, row.skill)}>
                    {t(lang, `打开${skillLabels[row.skill].zh}练习`, `Open ${skillLabels[row.skill].en.toLowerCase()} practice`)}
                  </button>
                </div>
              </details>
            </article>;
          })}
        </div> : <p className="empty-text">{t(lang, "所选模式暂时没有可分析的题型数据。", "No question-type data for the selected cohorts yet.")}</p>}
      </section>
      <div className="two-column">
        <section className="card">
          <h3>{t(lang, "精听投入", "Intensive listening time")}</h3>
          <p>
            {intensive.length} {t(lang, "次完成", "completions")} ·{" "}
            {Math.round(
              intensive.reduce((s, a) => s + a.duration_seconds, 0) / 60,
            )}{" "}
            min
          </p>
          <p className="muted small">
            {t(
              lang,
              "精听用时独立统计，不参与客观题正确率。",
              "Listening time stays separate from objective answer accuracy.",
            )}
          </p>
        </section>
        <section className="card">
          <h3>{t(lang, "词汇拼写记录", "Spelling records")}</h3>
          <p>
            {spelling.length} {t(lang, "轮练习", "sessions")} ·{" "}
            {spelling.reduce((s, a) => s + a.correct, 0)}/
            {spelling.reduce((s, a) => s + a.total, 0)}{" "}
            {t(lang, "拼写正确", "spelled correctly")}
          </p>
          <p className="muted small">
            {t(
              lang,
              "拼写统计独立于词汇熟悉度；不推算雅思分数。",
              "Spelling stays separate from familiarity; no IELTS band estimate.",
            )}
          </p>
        </section>
      </div>
    </>
  );
}
