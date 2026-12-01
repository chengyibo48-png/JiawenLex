"use client";

import { useState } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";
import { skills, skillLabels } from "@/lib/study";
import type { Language, Skill } from "@/lib/types";
import type { ViewActions } from "./views";
import { t } from "./workspace";
import styles from "./study-visuals.module.css";

type Copy = [zh: string, en: string];
const exercises: Record<Skill, {
  title: Copy;
  context: string;
  cue: string;
  alternate: string;
  prompt: Copy;
  options: string[];
  answer: number;
  explanation: Copy;
  drill: Copy;
  review: Copy;
}> = {
  reading: {
    title: ["识别同义改写", "Spot a paraphrase"],
    context: "The community centre expanded its evening classes after a rise in demand from full-time employees.",
    cue: "after a rise in demand from full-time employees",
    alternate: "expanded its evening classes",
    prompt: ["社区中心为什么增加晚间课程？", "Why did the community centre add evening classes?"],
    options: ["More people with full-time jobs wanted classes.", "The centre reduced its daytime opening hours.", "The classes attracted fewer people than expected."],
    answer: 0,
    explanation: ["“a rise in demand” 对应 “more people wanted classes”。“full-time employees” 换成了 “people with full-time jobs”。", "“A rise in demand” becomes “more people wanted classes,” and “full-time employees” becomes “people with full-time jobs.”"],
    drill: ["限时定位", "Timed scanning"],
    review: ["标记同义改写", "Review paraphrases"],
  },
  listening: {
    title: ["听力文字稿 · 识别改口", "Listening transcript · Spot a correction"],
    context: "I thought we were meeting at quarter past nine, but the organiser has just moved it to half past nine.",
    cue: "moved it to half past nine",
    alternate: "meeting at quarter past nine",
    prompt: ["根据这段文字稿，会议最终几点开始？", "According to the transcript, when will the meeting start?"],
    options: ["9:00", "9:15", "9:30"],
    answer: 2,
    explanation: ["“but” 引出调整，“moved it to” 后面才是新时间。9:15 是说话者原以为的时间。", "“But” introduces the change. The new time follows “moved it to.” 9:15 was the speaker’s original understanding."],
    drill: ["跟录音做题", "Practise with audio"],
    review: ["回听改口位置", "Replay corrections"],
  },
  writing: {
    title: ["把论点写成有因果的段落", "Develop an argument with a mechanism"],
    context: "Cities should improve bus services to reduce car use.",
    cue: "reduce car use",
    alternate: "Cities should improve bus services",
    prompt: ["哪一句最能解释这个措施如何减少开车？", "Which sentence best explains how the policy could reduce car use?"],
    options: ["Many large cities have buses and private cars.", "Frequent departures make buses a reliable option for commuters who would otherwise drive.", "Improving bus services is an important issue for society."],
    answer: 1,
    explanation: ["这句给出了具体链条：发车更频繁，通勤时间更可预期，原本开车的人才有理由换乘。", "The sentence supplies a mechanism: frequent departures make buses dependable enough for some drivers to switch."],
    drill: ["写一个论证段", "Draft an argument"],
    review: ["检查因果链", "Check the reasoning"],
  },
  speaking: {
    title: ["用一个具体细节展开回答", "Develop an answer with one concrete detail"],
    context: "Describe a place where you like to study. “I usually study at the local library.”",
    cue: "the local library",
    alternate: "where you like to study",
    prompt: ["哪一句最适合接在这句话后面？", "Which sentence best develops that answer?"],
    options: ["Yes, it is a place and I study there.", "In conclusion, studying is of paramount importance.", "I take a seat by the window because it is quiet enough for me to read without headphones."],
    answer: 2,
    explanation: ["座位、环境和原因都能从经历里说出来。一个具体细节就足以让答案继续向前。", "The seat, setting and reason are easy to describe from experience. One concrete detail gives the answer somewhere to go."],
    drill: ["开口录一遍", "Record a response"],
    review: ["回听细节和停顿", "Review details and pauses"],
  },
};

const steps: Copy[] = [["读题与选择", "Read and choose"], ["核对证据", "Check the evidence"], ["分配练习时间", "Plan practice time"]];

export function StudyMethodLab({ lang, openPractice }: { lang: Language; openPractice: ViewActions["openPractice"] }) {
  const [skill, setSkill] = useState<Skill>("reading");
  const [step, setStep] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [match, setMatch] = useState<string | null>(null);
  const [drill, setDrill] = useState(15);
  const exercise = exercises[skill];
  const copy = (value: Copy) => t(lang, ...value);
  const drillMinutes = 30;
  const [before, after] = exercise.context.split(exercise.cue);

  function reset(next: Skill) {
    setSkill(next);
    setStep(0);
    setChoice(null);
    setMatch(null);
    setDrill(15);
  }

  return <section className={`card route-method-stage ${styles.lab}`} aria-label={t(lang, "四科方法演练", "Strategy practice by skill")}>
    <div className={styles.heading}>
      <div><h3>{t(lang, "四科方法演练", "Strategy practice by skill")}</h3>
        <p className="muted small">{t(lang, "用原创示例练习一道判断，再把方法带进正式练习。", "Try a short original example, then apply the strategy in practice.")}</p>
      </div>
      <button type="button" className="text-action" onClick={() => reset(skill)}><RotateCcw size={16} aria-hidden="true" />{t(lang, "重新演练", "Restart example")}</button>
    </div>
    <div className={`segmented ${styles.labSkill}`} role="group" aria-label={t(lang, "选择演练科目", "Choose a skill")}>
      {skills.map(item => <button type="button" key={item} aria-pressed={skill === item} className={skill === item ? "active" : ""}
        onClick={() => { if (item !== skill) reset(item); }}>{skillLabels[item][lang]}</button>)}
    </div>
    <ol className={styles.labSteps} aria-label={t(lang, "演练步骤", "Example steps")}>
      {steps.map((label, index) => <li key={label[1]}><button type="button" aria-current={step === index ? "step" : undefined}
        disabled={index > 0 && choice === null} onClick={() => setStep(index)}>{index + 1}. {copy(label)}</button></li>)}
    </ol>
    <div className={`route-method-scene ${styles.labScene}`} key={`${skill}:${step}`}>
      <h4 aria-live="polite">{step === 2 ? copy(steps[2]) : copy(exercise.title)}</h4>
      {step === 0 && <>
        <blockquote className={styles.labQuote} lang="en">{exercise.context}</blockquote>
        <p>{copy(exercise.prompt)}</p>
        <div className={styles.labOptions} role="group" aria-label={t(lang, "选择答案", "Choose an answer")}>
          {exercise.options.map((option, index) => <button type="button" className={styles.option} lang="en"
            key={option} aria-pressed={choice === index} onClick={() => { setChoice(index); setMatch(null); }}>{option}</button>)}
        </div>
        {choice !== null && <p role="status" className={styles.labFeedback} data-correct={choice === exercise.answer}>
          {choice === exercise.answer ? t(lang, "判断正确。可以核对证据。", "Correct. Now check the evidence.")
            : t(lang, "可以再选一次，或核对证据看差别。", "Try another option or check the evidence to see the difference.")}
        </p>}
      </>}
      {step === 1 && <>
        <blockquote className={styles.labQuote} lang="en">{before}{match === exercise.cue ? <mark>{exercise.cue}</mark> : exercise.cue}{after}</blockquote>
        <p className="muted small">{t(lang, "你的选择", "Your choice")} · <span lang="en">{exercise.options[choice!]}</span></p>
        <p><strong>{t(lang, "参考选择", "Suggested answer")}</strong> · <span lang="en">{exercise.options[exercise.answer]}</span></p>
        <p>{t(lang, "选出与参考选择对应的原文线索。", "Match the suggested answer to its cue in the source.")}</p>
        <div className={styles.labOptions} role="group" aria-label={t(lang, "配对原文线索", "Match the source cue")}>
          {(skill === "reading" || skill === "speaking" ? [exercise.alternate, exercise.cue] : [exercise.cue, exercise.alternate]).map(phrase =>
            <button type="button" key={phrase} className={styles.option} lang="en" aria-pressed={match === phrase} onClick={() => setMatch(phrase)}>{phrase}</button>)}
        </div>
        {match && <p role="status" className={styles.labFeedback} data-correct={match === exercise.cue}>{match === exercise.cue
          ? copy(exercise.explanation) : t(lang, "再试一次，找出直接支持参考选择的线索。", "Try again and look for the cue that directly supports the answer.")}</p>}
      </>}
      {step === 2 && <div className={styles.labBudget}>
        <p>{t(lang, "把 30 分钟分给练习和复盘，拖动滑块看看两段时间如何变化。", "Split 30 minutes between practice and review. Move the slider to try different allocations.")}</p>
        <label>{copy(exercise.drill)}
          <input type="range" min="5" max="25" value={drill} aria-valuetext={t(lang, `${drill} 分钟`, `${drill} minutes`)} onChange={event => setDrill(event.target.valueAsNumber)} />
        </label>
        <div className={styles.budgetTrack} aria-hidden="true">
          <i style={{ width: `${100 * drill / drillMinutes}%` }} /><i style={{ width: `${100 * (drillMinutes - drill) / drillMinutes}%` }} />
        </div>
        <p><strong>{drill} min</strong> {copy(exercise.drill)} · <strong>{drillMinutes - drill} min</strong> {copy(exercise.review)}</p>
      </div>}
      <div className="button-row">
        {step > 0 && <button type="button" className="button secondary" onClick={() => setStep(step - 1)}>{t(lang, "上一步", "Previous step")}</button>}
        {step < 2 ? <button type="button" className="button primary" disabled={choice === null} onClick={() => setStep(step + 1)}>
          {copy(steps[step + 1])}<ArrowRight size={16} aria-hidden="true" />
        </button> : <button type="button" className="button primary" onClick={() => openPractice(null, skill)}>
          {t(lang, `打开${skillLabels[skill].zh}练习`, `Open ${skillLabels[skill].en.toLowerCase()} practice`)}<ArrowRight size={16} aria-hidden="true" />
        </button>}
      </div>
    </div>
  </section>;
}
