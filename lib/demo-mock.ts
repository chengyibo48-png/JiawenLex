import content from "./demo-mock-content.json" with { type: "json" };
import type { MockPaper, MockPart } from "./mock-exam";

const audioSeconds = [74.795193, 67.355828, 77.334694, 70.489206];
const writingPrompts = [
  ["Task 1 · Bicycle journeys", "The table shows the proportion of trips made by bicycle in three districts in 2010, 2015 and 2020. Summarise the main features and make comparisons where relevant. Write at least 150 words.",
    ""],
  ["Task 2 · Repairing and replacing", "Some people think communities should spend more on facilities that help people repair household goods. Others believe this money should be used to improve recycling services. Discuss both views and give your own opinion. Write at least 250 words.", ""],
];
const speakingPrompts = [
  ["Part 1 · Borrowing", "How often do you borrow things from people you know? What was the last item you borrowed? Is it easy to share things where you live? Do you prefer to lend things to friends or family?", ""],
  ["Part 2 · A practical skill", "Describe a practical skill you learned from another person. Say what the skill was, who helped you learn it, and where you first tried it. Explain how you use it now or why you would like to practise it again.", ""],
  ["Part 3 · Learning outside school", "How can communities make practical skills easier to learn? Do people learn differently from a relative and from a teacher? Should employers give workers time to practise skills unrelated to their job? How might technology change the way practical skills are passed on?", ""],
];
function responseParts(prefix: string, prompts: string[][]): MockPart[] {
  return prompts.map(([title, prompt, passage], index) => ({
    id: `${prefix}-${index + 1}`, revision: 1, title, prompt, passage, questions: [],
  }));
}
const alternatives: Record<string, string[]> = {
  "11:15": ["eleven fifteen", "11.15"], photographs: ["photos"], aluminium: ["aluminum"],
  "-20": ["minus twenty", "minus 20"], text: ["text message", "SMS"],
};
function objectiveParts(kind: "listening" | "reading"): MockPart[] {
  return content[kind].map((entry, index) => ({
    id: `demo-${kind}-${index + 1}`, revision: 1, title: entry.title,
    prompt: "Use no more than two words and/or a number for each answer.",
    passage: "passage" in entry ? entry.passage.replace(/\\n/g, "\n") : "",
    audioSeconds: kind === "listening" ? audioSeconds[index] : undefined,
    asset: kind === "listening" ? `/mock-demo/listening-${index + 1}.mp3` : undefined,
    questions: entry.items.map(([prompt, answer], questionIndex) => ({
      id: String(questionIndex + 1), type: "short", prompt, answer_mode: "text", verified: true, word_limit: 2,
      answers: [answer, ...(alternatives[answer] ?? [])], explanation: "",
    })),
  }));
}
const spoken = responseParts("demo-speaking", speakingPrompts);

export const demoMockPapers: MockPaper[] = [
  { id: "demo-academic", title: "JiawenLex · 原创听读写演示 / Original Academic demo", kind: "academic", original: true, stages: [
    { key: "listening", seconds: Math.ceil(audioSeconds.reduce((sum, seconds) => sum + seconds, 0)) + 120, parts: objectiveParts("listening") },
    { key: "reading", seconds: 3600, parts: objectiveParts("reading") },
    { key: "writing", seconds: 3600, parts: responseParts("demo-writing", writingPrompts).map((part, index) => index === 0 ? {
      ...part, table: { headings: ["District", "2010", "2015", "2020"], rows: [
        ["North", "12%", "16%", "23%"], ["Central", "18%", "20%", "21%"], ["Riverside", "7%", "14%", "26%"],
      ] },
    } : part) },
  ] },
  { id: "demo-speaking", title: "JiawenLex · 原创口语演示 / Original speaking demo", kind: "speaking", original: true, stages: [
    { key: "interview", seconds: 270, parts: [spoken[0]] },
    { key: "preparation", seconds: 60, parts: [spoken[1]] },
    { key: "longTurn", seconds: 120, parts: [spoken[1]] },
    { key: "discussion", seconds: 270, parts: [spoken[2]] },
  ] },
];
