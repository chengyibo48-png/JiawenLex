import type { Skill, View } from "./types";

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
};

const views: View[] = ["today", "practice", "vocabulary", "plan", "library", "methods", "progress", "settings", "admin"];
const skills: Skill[] = ["reading", "listening", "writing", "speaking"];

export function readWorkspaceLocation(hash: string): WorkspaceLocation {
  const [path, query] = hash.slice(1).split("?", 2);
  const view = views.find(value => value === path) ?? "today";
  const params = new URLSearchParams(query);
  const get = (key: string) => params.get(key)?.slice(0, 160) || undefined;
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
