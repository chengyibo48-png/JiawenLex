import type { Skill, View } from "./types";

export type StudyRoom = Skill | "vocabulary";
export type YarnStage = "ball" | "garden" | "cap";

export type WorkspaceLocation = {
  view: View;
  skill?: Skill;
  material?: string;
  task?: string;
  attempt?: string;
  question?: string;
  unit?: string;
  topic?: string;
  area?: "sets" | "micro" | "mock";
  mock?: string;
  room?: StudyRoom;
  map?: "town";
  stage?: YarnStage;
  node?: string;
  week?: string;
  subject?: Skill;
  origin?: "garden";
};

const views: View[] = ["today", "practice", "vocabulary", "plan", "library", "methods", "progress", "settings", "admin"];
const skills: Skill[] = ["reading", "listening", "writing", "speaking"];
const rooms: StudyRoom[] = [...skills, "vocabulary"];
const yarnNode = /^(?:vocabulary|\d{4}-\d{2}-\d{2}\.(?:listening|reading|writing|speaking))$/;

export function readWorkspaceLocation(hash: string): WorkspaceLocation {
  const [path, query] = hash.slice(1).split("?", 2);
  const view = views.find(value => value === path) ?? "today";
  const params = new URLSearchParams(query);
  const get = (key: string) => params.get(key)?.slice(0, 160) || undefined;
  if (view === "today") {
    if (path !== "today") return { view };
    const room = rooms.find(item => item === get("room"));
    const rawWeek = get("week"), rawNode = get("node");
    const week = rawWeek && /^\d{4}-\d{2}-\d{2}$/.test(rawWeek) ? { week: rawWeek } : {};
    const node = rawNode && yarnNode.test(rawNode) ? { node: rawNode } : {};
    if (room) return get("origin") === "garden" ? { view, room, origin: "garden", ...week, ...node } : { view, room };
    if (get("map") === "town") return { view, map: "town" };
    const stage = get("stage");
    if (stage === "garden") return { view, stage, ...week, ...node };
    if (stage === "cap") {
      const subject = skills.find(skill => skill === get("subject"));
      return subject ? { view, stage, ...week, subject } : { view, stage, ...week };
    }
    return { view, ...week };
  }
  if (view === "practice") {
    const area = get("area");
    return {
      view, skill: skills.find(value => value === get("skill")), material: get("material"),
      task: get("task"), unit: get("unit"), topic: get("topic"), mock: get("mock"),
      area: area === "mock" || area === "micro" ? area : "sets",
    };
  }
  if (view === "progress") return { view, attempt: get("attempt"), question: get("question") };
  return { view };
}

export function workspaceHash({ view, ...location }: WorkspaceLocation) {
  const query = new URLSearchParams();
  Object.entries(location).forEach(([key, value]) => { if (value) query.set(key, value); });
  return "#" + view + (query.size ? "?" + query : "");
}
