import type { StudyRoom } from "@/lib/workspace-location";

export type StudyStation = StudyRoom;
export type StudyStationDetail = {
  id: StudyStation;
  title: string;
  summary: string;
  submitted: number;
  state: "ready" | "done" | "open";
  overdue?: boolean;
  actionLabel: string;
  open: () => void;
};

export const studyRoomNames: Record<StudyStation, { zh: string; en: string; tool: [string, string] }> = {
  reading: { zh: "阅读馆", en: "Reading room", tool: ["翻开试卷", "Open the reading desk"] },
  listening: { zh: "听力电台", en: "Listening station", tool: ["打开播带", "Open the listening deck"] },
  writing: { zh: "写作印刷房", en: "Writing press", tool: ["铺开稿纸", "Open the writing desk"] },
  speaking: { zh: "口语录音棚", en: "Speaking studio", tool: ["打开话筒", "Open the speaking studio"] },
  vocabulary: { zh: "词汇档案室", en: "Word archive", tool: ["打开索引抽屉", "Open the card drawer"] },
};
