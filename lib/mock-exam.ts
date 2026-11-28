import { hasQuestionAnswer } from "./question-progress";
import { isCorrectAnswer, isGradableQuestion } from "./study";
import type { Question } from "./types";

export type MockKind = "academic" | "speaking";
export type MockPart = {
  id: string;
  revision: number;
  sourceDocumentId?: string;
  title: string;
  prompt: string;
  passage: string;
  table?: { headings: string[]; rows: string[][] };
  questions: Question[];
  audioSeconds?: number;
  asset?: string;
};
export type MockStage = { key: string; seconds: number; parts: MockPart[] };
export type MockPaper = { id: string; title: string; kind: MockKind; stages: MockStage[]; original?: boolean };
export type MockEntries = Record<string, string>;
export type MockRun = {
  id: string;
  paperId: string;
  title: string;
  kind: MockKind;
  version: number;
  stage: number;
  startedAt: number;
  deadline: number;
  status: "active" | "completed" | "interrupted";
  answers: MockEntries;
  flags: string[];
  scores?: Record<string, ReturnType<typeof mockScore>>;
  lastMutationId?: string;
};
export type MockChange = {
  action: "sync" | "submit" | "interrupt";
  version: number;
  stage: number;
  answers?: MockEntries;
  flags?: string[];
  mutationId?: string;
};
export type MockReceipt = {
  unavailable?: boolean;
  run: MockRun;
  now: number;
  stages: { key: string; seconds: number }[];
  current: MockStage | null;
  result: MockStage[] | null;
};

export const mockField = (part: MockPart, question: string) => part.id + ":" + question;
export const responseField = "__response__";
export const mockStages = {
  listening: ["听力", "Listening"], reading: ["阅读", "Reading"], writing: ["写作", "Writing"],
  interview: ["口语 Part 1", "Speaking Part 1"], preparation: ["口语 Part 2 准备", "Speaking Part 2 preparation"],
  longTurn: ["口语 Part 2 作答", "Speaking Part 2 response"], discussion: ["口语 Part 3", "Speaking Part 3"],
} as const;

export function newMockRun(id: string, paper: MockPaper, now: number): MockRun {
  return {
    id, paperId: paper.id, title: paper.title, kind: paper.kind,
    version: 1, stage: 0, startedAt: now, deadline: now + paper.stages[0].seconds * 1000,
    status: "active", answers: {}, flags: [],
  };
}

export function advanceMock(run: MockRun, paper: MockPaper, now: number, submit = false): MockRun {
  if (run.status !== "active") return run;
  let next = run;
  while (submit || now >= next.deadline) {
    const startedAt = submit && now < next.deadline ? now : next.deadline;
    submit = false;
    const stage = next.stage + 1;
    if (!paper.stages[stage]) return { ...next, status: "completed", scores: Object.fromEntries(
      paper.stages.filter(item => item.key === "listening" || item.key === "reading")
        .flatMap(item => item.parts.map(part => [part.id, mockScore(part, next.answers)])),
    ) };
    next = { ...next, stage, startedAt, deadline: startedAt + paper.stages[stage].seconds * 1000 };
  }
  return next;
}

export function changeMock(run: MockRun, paper: MockPaper, change: MockChange, now: number): MockRun {
  if (run.status !== "active" || (change.mutationId && change.mutationId === run.lastMutationId)) return run;
  const current = advanceMock(run, paper, now);
  if (current !== run || change.stage !== run.stage) {
    return change.action === "interrupt" && current.status === "active" ? { ...current, status: "interrupted" } : current;
  }
  const permitted = new Map<string, number>();
  const stage = paper.stages[run.stage];
  if (stage.key !== "preparation") for (const part of stage.parts) {
    if (stage.key === "listening" || stage.key === "reading") {
      for (const question of part.questions) permitted.set(mockField(part, question.id), 2000);
    } else {
      permitted.set(mockField(part, responseField), 30000);
    }
  }
  const answers = { ...run.answers };
  for (const [key, value] of Object.entries(change.answers ?? {})) {
    const max = permitted.get(key);
    if (max && value.length <= max) answers[key] = value;
  }
  const flags = change.flags && ["listening", "reading"].includes(stage.key)
    ? [...new Set([...run.flags.filter(key => !permitted.has(key)), ...change.flags.filter(key => permitted.has(key))])]
    : run.flags;
  const updated = { ...run, answers, flags, lastMutationId: change.mutationId };
  if (change.action === "interrupt") return { ...updated, status: "interrupted" };
  if (change.action === "submit" && canSubmitMockStage(stage, run.deadline, now)) return advanceMock(updated, paper, now, true);
  return updated;
}

export function canSubmitMockStage(stage: Pick<MockStage, "key">, deadline: number, now: number) {
  return now < deadline && (stage.key !== "listening" || now >= deadline - 120000);
}

export function mockReceipt(run: MockRun, paper: MockPaper, now: number): MockReceipt {
  const current = run.status === "active" ? paper.stages[run.stage] : null;
  return {
    run, now, stages: paper.stages.map(({ key, seconds }) => ({ key, seconds })),
    current: current && { ...current, parts: current.parts.map(part => ({
      ...part, questions: part.questions.map(({ id, type, prompt, answer_mode, choices, word_limit, answer_limit_text }) => ({
        id, type, prompt, answer_mode, choices, word_limit, answer_limit_text, answers: [], explanation: "",
      })),
    })) },
    result: run.status === "completed" && paper.stages.length ? paper.stages : null,
  };
}

export function mockScore(part: MockPart, answers: MockEntries) {
  return part.questions.filter(isGradableQuestion).reduce((score, question) => {
    const answer = answers[mockField(part, question.id)] ?? "";
    score.total++;
    if (!hasQuestionAnswer(answer, question)) score.unanswered++;
    else if (isCorrectAnswer(question, answer)) score.correct++;
    else score.wrong++;
    return score;
  }, { total: 0, correct: 0, unanswered: 0, wrong: 0 });
}
