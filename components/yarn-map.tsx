"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, CalendarDays, ChevronLeft, ChevronRight, Feather, Headphones, Mic, Minus, Plus, RotateCcw, Sprout, X } from "lucide-react";
import { skillLabels } from "@/lib/study";
import type { Language, Skill, StudyTask, WorkspaceData } from "@/lib/types";
import { yarnSkills, type YarnDay, type yarnWeek } from "@/lib/yarn-week";
import type { StudyRoom, YarnStage } from "@/lib/workspace-location";
import { studyRoomNames, type StudyStationDetail } from "./study-map-stations";
import { flatYarn } from "./yarn-flat";
import { cameraHomes, campusStations, clamp, frameCamera, mix, phases, zoomFolio, sceneProgress, sceneTime, smooth, yarnColors,
  type CameraPose, type Project, type YarnFrame, type YarnRenderer } from "./yarn-shapes";
import styles from "./yarn-map.module.css";

const icons = [Headphones, BookOpen, Feather, Mic, Sprout];
const wording = {
  zh: ["备考档案", "进度日历", "周复盘"], en: ["Study folio", "Study calendar", "Week review"],
};
const locale = { zh: "zh-CN", en: "en" };
const states = { future: -1, open: 0, ready: 1, overdue: 1, done: 2, submitted: 3 };
type Destination = { node: string; week?: string };
type Transition = { from: number; to: number; elapsed: number; duration: number; write: boolean; destination?: Destination };
type Grab = { id: number; x: number; y: number; base: number; reach: number; distance: number };

export function YarnMap({ lang, dark, stage, node, week, due, materials, onStage, onNode, startTask, taskErrors,
  openPractice, openReview, openWords, openProgress, openRoom, closeRoom, room, roomOrigin, navigationRevision,
  todayNode, targetWeek, recommendationTitle, canGoBack, canGoForward, onWeek, subject, onSubject, describeTask, training }: {
  lang: Language; dark: boolean; stage: YarnStage; node?: string; week: ReturnType<typeof yarnWeek>;
  due: number; materials: WorkspaceData["materials"]; onStage: (stage: YarnStage, node?: string, targetWeek?: string) => void; onNode: (id?: string) => void;
  startTask: (task: StudyTask) => void; taskErrors: Record<string, string>; describeTask: (task: StudyTask) => string;
  openPractice: (skill: Skill) => void; openReview: (id: string) => void; openWords: () => void; openProgress: () => void; openRoom: (room: StudyRoom) => void;
  todayNode?: string; targetWeek?: string; recommendationTitle?: string; canGoBack: boolean; canGoForward: boolean; onWeek: (delta: -1 | 0 | 1) => void; subject?: Skill; onSubject: (skill: Skill) => void;
  room: StudyRoom | null; roomOrigin?: "garden"; closeRoom: () => void; navigationRevision: number;
  training: StudyStationDetail[];
}) {
  const labels = wording[lang];
  const tr = (zh: string, en: string) => lang === "zh" ? zh : en;
  const label = useId(), detailId = useId();
  const displayDate = new Intl.DateTimeFormat(locale[lang], { weekday: "short", month: "numeric", day: "numeric", timeZone: "UTC" });
  const dayName = (day: YarnDay) => displayDate.format(new Date(`${day.date}T12:00:00Z`));
  const shortDate = new Intl.DateTimeFormat(locale[lang], { month: "short", day: "numeric", timeZone: "UTC" });
  const range = (from: string, to: string) => `${shortDate.format(new Date(`${from}T12:00:00Z`))} – ${shortDate.format(new Date(`${to}T12:00:00Z`))}`;
  const dayIndex = node === "vocabulary" ? 28 : week.nodes.findIndex(day => day.id === node);
  const day = week.nodes[dayIndex];
  const [category, setCategory] = useState<Skill>(day?.skill ?? "listening");
  const recapSkill = subject ?? week.subjects.find(item => item.nextTask)?.skill ?? "reading";
  const [pendingOnly, setPendingOnly] = useState(false);
  const [focusBranch, setFocusBranch] = useState(false);
  const dateButtons = useRef(new Map<string, HTMLButtonElement>());
  const [backend, setBackend] = useState<"2d" | "3d">("2d");
  const [shown, setShown] = useState(stage);
  const [pending, setPending] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [roomReady, setRoomReady] = useState(Boolean(room));
  const [usingInstrument, setUsingInstrument] = useState(false);
  const stageBox = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), fallback = useRef<HTMLCanvasElement>(null);
  const details = useRef<HTMLDivElement>(null);
  const roomAction = useRef<HTMLButtonElement>(null), instrumentTimer = useRef<number | undefined>(undefined);
  const roomWanted = useRef(room), readiness = useRef(Boolean(room)), previousRoom = useRef<StudyRoom | null>(null);
  const returnToStation = useRef<StudyRoom | null>(null);
  const tap = useRef<{ id: number; x: number; y: number } | null>(null);
  const handle = useRef<HTMLButtonElement>(null), pinNodes = useRef<(HTMLButtonElement | null)[]>([]);
  const projections = useRef<{ x: number; y: number; visible: boolean }[]>([]);
  const render = useRef<YarnRenderer | null>(null), schedule = useRef<() => void>(() => {});
  const active = useRef<Grab | null>(null);
  const pointers = useRef(new Map<number, [number, number]>());
  const wasPinching = useRef(false);
  const suppressTouchClickUntil = useRef(0);
  const reduced = useRef(false), transition = useRef<Transition | null>(null);
  const lastFrame = useRef(0);
  const travel = useRef<CameraPose>({ yaw: 0, pitch: 0, zoom: 1 });
  const first = phases.indexOf(stage);
  const current = useRef<YarnFrame>({ progress: first, pull: [0, 0], grip: null, camera: { ...cameraHomes[first] }, selected: -1,
    todayColumn: -1, states: [], capSelection: -1, activity: [], prior: [], stationStates: [],
    room, roomMix: room ? 1 : 0, suggested: null, effectAge: 2, instrument: 0, recommendation: -1, recommendationTitle: "", archived: -1, ambient: 0 });
  const actions = useRef({ onStage });
  const target = useRef(first);
  const requestedStage = useRef(stage);
  const lastNavigation = useRef(navigationRevision);
  const stateKey = week.nodes.map(item => states[item.status]).join(",");
  const activityKey = week.subjects.map(item => item.activityMask).join(",");
  const priorKey = week.subjects.map(item => item.priorMask).join(",");
  const todayColumn = week.nodes.slice(0, 7).findIndex(item => item.date === week.today);
  const suggestion = campusStations.find(site => todayNode === site.id || todayNode?.endsWith(`.${site.id}`))?.id ?? null;
  const stationKey = campusStations.map(site => {
    const item = training.find(item => item.id === site.id);
    return item?.overdue ? 3 : item?.state === "ready" ? 1 : item?.state === "done" ? 2 : 0;
  }).join("");

  const recommendedDay = todayNode && todayNode !== "vocabulary" ? new Date(todayNode.slice(0,10) + "T12:00:00Z").getUTCDay() : NaN;
  const recommendation = todayNode === "vocabulary" ? 28
    : suggestion && suggestion !== "vocabulary" && Number.isFinite(recommendedDay)
      ? yarnSkills.indexOf(suggestion) * 7 + (recommendedDay + 6) % 7 : -1;
  const archiveIndex = week.nodes.reduce((index, item, i) => item.skill === recapSkill && item.attempts.length ? i : index, -1);
  useEffect(() => {
    current.current.recommendation = recommendation;
    current.current.recommendationTitle = recommendationTitle ?? "";
    current.current.archived = archiveIndex;
    schedule.current();
  }, [recommendation, recommendationTitle, archiveIndex]);

  function arrive(at: number, write: boolean, destination?: Destination) {
    setShown(phases[at]); setPending(false);
    if (write) {
      requestedStage.current = phases[at];
      actions.current.onStage(phases[at], destination?.node, destination?.week);
    }
  }
  const settle = useRef(arrive);
  useEffect(() => { actions.current = { onStage }; settle.current = arrive; });

  function go(at: number, write = true, destination?: Destination) {
    const changedTarget = at !== target.current;
    target.current = at;
    const from = sceneTime(current.current.progress), to = sceneTime(at);
    const projection = projections.current[29], grip = current.current.grip;
    if (projection && grip) current.current.pull = [grip[0] - projection.x, grip[1] - projection.y];
    current.current.grip = null;
    active.current = null; setPulling(false);
    stageBox.current?.removeAttribute("data-pull-ready");
    stageBox.current?.style.removeProperty("--pull-distance");
    current.current.effectAge = reduced.current ? 2 : 0;
    pointers.current.clear(); wasPinching.current = false;
    if (changedTarget) travel.current = { yaw: 0, pitch: 0, zoom: 1 };
    if (reduced.current || Math.abs(from - to) < 1) {
      transition.current = null; current.current.progress = at; current.current.pull = [0, 0];
      settle.current(at, write, destination);
    } else {
      transition.current = { from, to, elapsed: 0, duration: Math.max(230, Math.abs(to - from)), write, destination };
      setPending(true);
    }
    schedule.current();
  }
  const followRoute = useRef(go);
  useEffect(() => { followRoute.current = go; });
  useEffect(() => {
    const popped = lastNavigation.current !== navigationRevision;
    lastNavigation.current = navigationRevision;
    if (requestedStage.current === stage && !popped) return;
    requestedStage.current = stage;
    followRoute.current(phases.indexOf(stage), false);
  }, [stage, navigationRevision]);
  useEffect(() => {
    roomWanted.current = room;
    if (room) {
      returnToStation.current = null;
      previousRoom.current = room;
      current.current.room = room;
      current.current.effectAge = reduced.current ? 2 : 0;
      travel.current = { yaw: 0, pitch: 0, zoom: 1 };
    }
    current.current.instrument = 0;
    setUsingInstrument(false);
    schedule.current();
    return () => { if (instrumentTimer.current !== undefined) window.clearTimeout(instrumentTimer.current); instrumentTimer.current = undefined; };
  }, [room, navigationRevision]);
  useEffect(() => {
    current.current.suggested = suggestion;
    current.current.stationStates = [...stationKey].map(Number);
    if (suggestion) current.current.effectAge = reduced.current ? 2 : 0;
    schedule.current();
  }, [stationKey, suggestion]);
  useLayoutEffect(() => {
    if (room) {
      (roomReady ? roomAction.current : stageBox.current)?.focus({ preventScroll: true });
    }
    else if (!room && !roomReady && previousRoom.current && shown === stage) {
      if (shown === "ball") returnToStation.current = previousRoom.current;
      const destination = node === "vocabulary" ? pinNodes.current[28]
        : node ? dateButtons.current.get(node) : undefined;
      (shown === "garden" && destination?.getClientRects().length ? destination : stageBox.current)?.focus({ preventScroll: true });
      previousRoom.current = null;
      schedule.current();
    }
  }, [node, room, roomReady, shown, stage]);
  useEffect(() => {
    current.current.selected = dayIndex;
    current.current.todayColumn = todayColumn;
    current.current.states = stateKey.split(",").map(Number);
    if (dayIndex >= 0) current.current.effectAge = reduced.current ? 2 : 0;
    schedule.current();
  }, [dayIndex, stateKey, todayColumn]);
  useEffect(() => {
    current.current.activity = activityKey.split(",").map(Number);
    current.current.prior = priorKey.split(",").map(Number);
    current.current.capSelection = yarnSkills.indexOf(recapSkill);
    schedule.current();
  }, [activityKey, priorKey, recapSkill]);
  const selectedSkill = day?.skill;
  useEffect(() => { if (selectedSkill) setCategory(selectedSkill); }, [selectedSkill]);

  const project = useCallback<Project>((index, x, y, visible) => {
    projections.current[index] = { x, y, visible };
    const button = index === 29 ? handle.current : pinNodes.current[index];
    if (!button) return;
    const location = index === 29 && current.current.grip ? current.current.grip : index === 29 ? [x + current.current.pull[0], y + current.current.pull[1]] : [x, y];
    const box = stageBox.current;
    if (!box) return;
    const side = index === 55 ? (box.clientWidth < 500 ? 74 : 102) : index === 29 && !current.current.grip ? 53 : 27;
    const left = `${Math.round(clamp(location[0], side, box.clientWidth - side)*2)/2}px`;
    const top = `${Math.round(clamp(location[1], 46, box.clientHeight - (index === 29 ? 56 : 29))*2)/2}px`;
    const projected = String(visible || (index === 29 && current.current.progress < 1.65));
    if (button.style.getPropertyValue("--yarn-x") !== left) button.style.setProperty("--yarn-x", left);
    if (button.style.getPropertyValue("--yarn-y") !== top) button.style.setProperty("--yarn-y", top);
    if (button.dataset.projected !== projected) button.dataset.projected = projected;
  }, []);

  useEffect(() => {
    const box = stageBox.current, layer = host.current, canvas = fallback.current;
    if (!box || !layer || !canvas) return;
    const preferences = matchMedia("(prefers-reduced-motion: reduce)");
    reduced.current = preferences.matches;
    let frameId = 0, ambientTimer = 0, disposed = false, visible = true, web: YarnRenderer | null = null;
    const flat = flatYarn(canvas, dark, project);
    render.current = flat;
    setBackend("2d");
    function queue() { if (!frameId && !disposed && !document.hidden) frameId = requestAnimationFrame(draw); }
    function fallBack(cause?: unknown) {
      if (disposed) return;
      if (cause && (process.env.NODE_ENV === "development" || location.hostname === "127.0.0.1")) {
        console.warn("Study folio switched to its 2D renderer", cause);
      }
      render.current = flat; setBackend("2d");
      web?.dispose(); web = null;
      queue();
    }
    function draw(now: number) {
      frameId = 0;
      const previousFrame = lastFrame.current;
      const dt = lastFrame.current ? Math.min(80, now - lastFrame.current) : 16;
      lastFrame.current = now;
      const live = current.current, flight = transition.current;
      if (flight) {
        flight.elapsed += dt;
        const linear = reduced.current ? 1 : clamp(flight.elapsed / flight.duration);
        const eased = smooth(0, 1, linear);
        live.progress = sceneProgress(mix(flight.from, flight.to, eased));
        if (linear === 1) {
          transition.current = null;
          settle.current(target.current, flight.write, flight.destination);
        }
      }
      if (!active.current && (live.pull[0] || live.pull[1])) {
        live.pull = live.pull.map(n => Math.abs(n) < .5 ? 0 : n * .76) as [number, number];
      }
      const origin = Math.min(1, Math.floor(live.progress)), blend = smooth(0, 1, live.progress - origin);
      const cameras = cameraHomes.slice(origin, origin + 2);
      const targetRoomMix = roomWanted.current && live.progress < .08 ? 1 : 0;
      live.roomMix = reduced.current ? targetRoomMix : mix(live.roomMix, targetRoomMix, 1 - Math.exp(-dt / 165));
      if (Math.abs(live.roomMix - targetRoomMix) < .004) live.roomMix = targetRoomMix;
      if (!roomWanted.current && live.roomMix === 0) live.room = null;
      const roomReached = Boolean(roomWanted.current && live.roomMix > .91);
      if (readiness.current !== roomReached) { readiness.current = roomReached; setRoomReady(roomReached); }
      const angle = smooth(.1, .98, live.roomMix);
      const yaw = mix(mix(cameras[0].yaw, cameras[1].yaw, blend), .41, angle) + travel.current.yaw;
      const pitch = clamp(mix(mix(cameras[0].pitch, cameras[1].pitch, blend), .62, angle) + travel.current.pitch, .32, 1.37);
      const zoom = travel.current.zoom;
      const rate = reduced.current ? 1 : 1 - Math.exp(-dt / 83);
      live.camera.yaw = mix(live.camera.yaw, yaw, rate);
      live.camera.pitch = mix(live.camera.pitch, pitch, rate);
      live.camera.zoom = mix(live.camera.zoom, zoom, rate);
      const offsetX = travel.current.offsetX ?? 0, offsetZ = travel.current.offsetZ ?? 0;
      live.camera.offsetX = mix(live.camera.offsetX ?? 0, offsetX, rate);
      live.camera.offsetZ = mix(live.camera.offsetZ ?? 0, offsetZ, rate);
      const remaining = Math.abs(live.camera.yaw-yaw) + Math.abs(live.camera.pitch-pitch) + Math.abs(live.camera.zoom-zoom)
        + Math.abs(live.camera.offsetX-offsetX) + Math.abs(live.camera.offsetZ-offsetZ);
      if (visible && !reduced.current) live.ambient += (previousFrame ? Math.min(160, now - previousFrame) : dt) / 1000;
      live.effectAge = reduced.current ? 2 : Math.min(2, live.effectAge + dt / 1000);
      if (live.instrument > 0 && live.instrument < 1) live.instrument = Math.min(1, live.instrument + dt / 290);
      if (box) box.dataset.progress = live.progress.toFixed(3);
      if (visible) {
        try { render.current?.paint(live); } catch (cause) {
          if (render.current === flat) render.current = null;
          else fallBack(cause);
        }
      }
      if (returnToStation.current && live.roomMix === 0) {
        const index = campusStations.findIndex(site => site.id === returnToStation.current);
        if (box === document.activeElement) pinNodes.current[50 + index]?.focus({ preventScroll: true });
        returnToStation.current = null;
      }
      if (transition.current || remaining > .001 || live.roomMix !== targetRoomMix || (!active.current && (live.pull[0] || live.pull[1])) ||
        (visible && (live.effectAge < 1.45 || (live.instrument > 0 && live.instrument < 1)))) queue();
      else if (visible && !reduced.current && web) {
        if (!ambientTimer) ambientTimer = window.setTimeout(() => { ambientTimer = 0; queue(); }, live.roomMix > .85 ? 62 : 105);
      } else lastFrame.current = 0;
    }
    function lifecycle() {
      if (document.hidden) { cancelAnimationFrame(frameId); window.clearTimeout(ambientTimer); frameId = 0; ambientTimer = 0; lastFrame.current = 0; }
      else queue();
    }
    function onMotionPreference() { reduced.current = preferences.matches; queue(); }
    function wheel(event: WheelEvent) {
      if (document.activeElement !== box || active.current) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? 120 : 1);
      changeZoom(Math.exp(-clamp(delta, -102, 102) * .0041), event.clientX, event.clientY);
    }
    document.addEventListener("visibilitychange", lifecycle);
    preferences.addEventListener("change", onMotionPreference);
    box.addEventListener("wheel", wheel, { passive: false });
    const resize = new ResizeObserver(queue); resize.observe(box);
    const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) queue(); });
    intersection.observe(box);
    schedule.current = queue; queue();
    void import("./yarn-world").then(module => {
      if (disposed) return;
      web = module.weaveWorld(layer, dark, project, fallBack, queue);
      render.current = web;
      web.paint(current.current);
      if (web) setBackend("3d");
      queue();
    }).catch(fallBack);
    return () => {
      disposed = true; cancelAnimationFrame(frameId); window.clearTimeout(ambientTimer); resize.disconnect(); intersection.disconnect();
      document.removeEventListener("visibilitychange", lifecycle);
      preferences.removeEventListener("change", onMotionPreference);
      box.removeEventListener("wheel", wheel);
      web?.dispose(); flat.dispose(); render.current = null; schedule.current = () => {};
      lastFrame.current = 0;
    };
  }, [dark, project]);

  function changeZoom(by: number, clientX?: number, clientY?: number, previousX = clientX, previousY = clientY) {
    const view = travel.current, live = current.current;
    const box = stageBox.current?.getBoundingClientRect();
    const zoom = clamp(view.zoom * by, .70, live.roomMix > .6 ? 2.5 : 2.15);
    if (box && clientX !== undefined && clientY !== undefined && previousX !== undefined && previousY !== undefined) {
      const { half } = frameCamera(live, box.width / box.height);
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      const pitch = Math.max(.32, live.camera.pitch);
      const result = zoomFolio({ ...view, yaw: live.camera.yaw, pitch }, zoom,
        2 * half * live.camera.zoom / (box.height * view.zoom),
        [previousX - x, previousY - y], [clientX - x, clientY - y],
        Math.max(0, zoom - .75) * (live.roomMix > .6 ? 1.35 : 2.5));
      view.offsetX = result.offsetX;
      view.offsetZ = result.offsetZ;
    }
    view.zoom = zoom;
    schedule.current();
  }
  function rotate(x: number, y: number) {
    travel.current.yaw += x;
    travel.current.pitch = clamp(travel.current.pitch + y, -.42, .57);
    schedule.current();
  }
  function reset() { travel.current = { yaw: 0, pitch: 0, zoom: 1 }; schedule.current(); }
  function beginCamera(e: PointerEvent<HTMLDivElement>) {
    const control = (e.target as Element).closest("button");
    const touch = e.pointerType === "touch";
    if (e.button !== 0 || active.current || (control && !touch)) return;
    if (!touch) {
      e.currentTarget.focus({ preventScroll: true });
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.current.size > 1) { wasPinching.current = true; tap.current = null; }
    else if (!control) tap.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  function moveCamera(e: PointerEvent<HTMLDivElement>) {
    const old = pointers.current.get(e.pointerId);
    if (!old) return;
    const press = tap.current;
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 7) tap.current = null;
    const size = () => { const [a, b] = [...pointers.current.values()]; return b ? Math.hypot(a[0]-b[0], a[1]-b[1]) : 0; };
    const before = size();
    const previous = before > 0 ? [...pointers.current.values()] : [];
    pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (before > 0) {
      const [a,b] = [...pointers.current.values()];
      changeZoom(size() / before, (a[0]+b[0])/2, (a[1]+b[1])/2,
        (previous[0][0]+previous[1][0])/2, (previous[0][1]+previous[1][1])/2);
    } else if (!wasPinching.current && e.pointerType !== "touch") rotate((old[0]-e.clientX) * .008, (e.clientY-old[1]) * .006);
  }
  function endCamera(e: PointerEvent<HTMLDivElement>) {
    const press = tap.current;
    if (e.type === "pointerup" && press?.id === e.pointerId && !transition.current && current.current.progress < .04) {
      const hit = render.current?.pick?.(e.clientX, e.clientY);
      if (hit && room === hit) useInstrument(); else if (hit && !room) openRoom(hit);
    }
    if (press?.id === e.pointerId) tap.current = null;
    pointers.current.delete(e.pointerId);
    if (!pointers.current.size) {
      if (wasPinching.current) suppressTouchClickUntil.current = performance.now() + 360;
      wasPinching.current = false;
    }
  }
  function beginPull(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || transition.current || active.current || pointers.current.size || target.current >= 2) return;
    const box = stageBox.current;
    if (!box) return;
    e.preventDefault();
    e.stopPropagation();
    const width = box.clientWidth;
    active.current = { id: e.pointerId, x: e.clientX, y: e.clientY, base: target.current, reach: clamp(width * .12, 40, 120), distance: 0 };
    box.setAttribute("data-pull-ready", "false");
    box.setPointerCapture(e.pointerId);
    setPulling(true);
    current.current.effectAge = reduced.current ? 2 : 0;
    schedule.current();
  }
  function movePull(e: PointerEvent<HTMLDivElement>) {
    const grab = active.current;
    if (!grab || grab.id !== e.pointerId) return;
    const dx = e.clientX - grab.x, dy = e.clientY - grab.y;
    grab.distance = Math.hypot(dx, dy);
    stageBox.current?.style.setProperty("--pull-distance", `${100 * clamp(grab.distance / grab.reach)}%`);
    stageBox.current?.setAttribute("data-pull-ready", String(grab.distance >= grab.reach));
    const box = stageBox.current?.getBoundingClientRect();
    if (box) current.current.grip = [clamp(e.clientX - box.left, 27, box.width - 27), clamp(e.clientY - box.top, 46, box.height - 56)];
    current.current.progress = reduced.current ? grab.base : grab.base + clamp(grab.distance / grab.reach, 0, 1.25) * .62;
    schedule.current();
  }
  function endPull(e: PointerEvent<HTMLDivElement>) {
    const grab = active.current;
    if (!grab || grab.id !== e.pointerId) return;
    const distance = Math.hypot(e.clientX - grab.x, e.clientY - grab.y);
    const proceed = e.type === "pointerup" && (distance <= 5 || distance >= grab.reach);
    if (proceed && grab.base === 0) setPendingOnly(false);
    go(grab.base + Number(proceed), proceed,
      proceed && grab.base === 0 && todayNode ? { node: todayNode, week: targetWeek } : undefined);
  }

  const statusLabel = (status: YarnDay["status"]) => ({
    open: tr("无记录", "No activity"), future: tr("未到日期", "Upcoming"), ready: tr("待办", "Planned"),
    overdue: tr("逾期未完成", "Overdue"), done: tr("任务完成", "Task complete"), submitted: tr("已提交", "Submitted"),
  })[status];
  const dayStatus = (item: YarnDay) => item.pending && (item.status === "done" || item.status === "submitted")
    ? tr(`${statusLabel(item.status)}，另有 ${item.pending} 项待办`, `${statusLabel(item.status)}, ${item.pending} pending`)
    : statusLabel(item.status);
  function revealDetails() {
    requestAnimationFrame(() => {
      const panel = details.current;
      if (panel && panel.getBoundingClientRect().bottom > innerHeight - 58) {
        panel.scrollIntoView({ block: "nearest", behavior: reduced.current ? "instant" : "smooth" });
      }
    });
  }
  const choose = (day: YarnDay) => { onNode(day.id); setCategory(day.skill); setFocusBranch(true); revealDetails(); };
  const chooseWords = () => { onNode("vocabulary"); revealDetails(); };
  function closeDetails() {
    const choice = node && dateButtons.current.get(node) || pinNodes.current[dayIndex];
    onNode();
    requestAnimationFrame(() => choice?.focus({ preventScroll: true }));
  }
  const gardening = shown === "garden" && !pending && !room;
  const cap = shown === "cap" && !pending && !room;
  const startView = shown === "ball" && !pending && !room;
  function previewStation(id: StudyRoom | null) {
    current.current.suggested = id ?? suggestion;
    current.current.effectAge = id && !reduced.current ? 0 : 2;
    schedule.current();
  }
  const roomDetail = room && training.find(item => item.id === room);
  function useInstrument() {
    if (!roomReady || !roomDetail || instrumentTimer.current !== undefined) return;
    if (reduced.current) { roomDetail.open(); return; }
    setUsingInstrument(true); current.current.instrument = .015; current.current.effectAge = 0;
    schedule.current();
    instrumentTimer.current = window.setTimeout(() => {
      instrumentTimer.current = undefined; setUsingInstrument(false); roomDetail.open();
    }, 305);
  }
  const recap = week.subjects.find(item => item.skill === recapSkill)!;
  const lastReview = recap.attempts.find(item => !item.purged_at);
  const handleText = shown === "garden" ? tr("拖动打开周复盘", "Pull to review the week") : tr("拖动展开档案", "Pull to open the folio");
  const currentWeek = week.today >= week.weekStart && week.today <= week.weekEnd;
  const selectedDays = week.nodes.filter(item => item.skill === category && (!pendingOnly || item.pending));
  const axisDays = cap ? recap.days : week.nodes.filter(item => item.skill === category);
  const elapsedDays = week.nodes.slice(0, 7).filter(item => item.date <= week.cutoff).length;
  function openRecapDay(item: YarnDay) {
    setPendingOnly(false); setCategory(item.skill); setFocusBranch(true); go(1, true, { node: item.id });
  }
  const delta = (current: number, prior: number) => {
    const difference = current - prior;
    return difference > 0 ? `+${difference}` : difference < 0 ? `−${Math.abs(difference)}` : tr("持平", "No change");
  };
  function taskRow(task: StudyTask) {
    const ready = task.status === "todo", upcoming = task.planned_date > week.today;
    return <li key={task.id} data-task-status={task.status}>
      <strong>{task.title}</strong>
      <small>{ready ? statusLabel(upcoming ? "ready" : task.planned_date < week.today ? "overdue" : "ready") : statusLabel("done")} · {task.minutes} min</small>
      {ready && <button type="button" className="text-action" onClick={() => startTask(task)} aria-label={`${describeTask(task)} · ${task.title}`}>
        {describeTask(task)}<ArrowUpRight size={15} /></button>}
      {taskErrors[task.id] && <span role="alert">{taskErrors[task.id]}</span>}
    </li>;
  }

  return <section className={styles.exhibit} aria-labelledby={label} data-yarn-scene={shown} onKeyDown={event => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (!room && !(gardening && node)) return;
    event.preventDefault();
    if (room) closeRoom(); else closeDetails();
  }}>
    <div className={styles.stage} ref={stageBox} tabIndex={0} role="group" aria-labelledby={label} data-backend={backend} data-pulling={pulling} data-room={room ?? undefined}
      data-focus-branch={focusBranch && gardening}
      onPointerDown={beginCamera}
      onClickCapture={event => {
        if (event.detail > 0 && (wasPinching.current || performance.now() < suppressTouchClickUntil.current)) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onPointerMove={event => active.current?.id === event.pointerId ? movePull(event) : moveCamera(event)}
      onPointerUp={event => active.current?.id === event.pointerId ? endPull(event) : endCamera(event)}
      onPointerCancel={event => active.current?.id === event.pointerId ? endPull(event) : endCamera(event)}
      onLostPointerCapture={event => active.current?.id === event.pointerId ? endPull(event) : endCamera(event)}
      onKeyDown={event => {
        if (event.target === event.currentTarget) {
          const directions: Record<string, [number, number]> = { ArrowLeft: [-.16,0], ArrowRight: [.16,0], ArrowUp: [0,-.12], ArrowDown: [0,.12] };
          const direction = directions[event.key];
          if (direction) rotate(...direction);
          else if (event.key === "+" || event.key === "=") changeZoom(1.18);
          else if (event.key === "-") changeZoom(1/1.18);
          else if (event.key === "Home") reset();
          else return;
          event.preventDefault();
        }
      }}>
      <canvas ref={fallback} className={styles.flat} style={{ visibility: backend === "3d" ? "hidden" : "visible" }} aria-hidden="true" />
      <div ref={host} className={styles.world} aria-hidden="true" />
      <h3 id={label} className={styles.sceneTitle} aria-live="polite">{room ? studyRoomNames[room][lang] : labels[phases.indexOf(shown)]}</h3>
      {startView && <div className={styles.campusKey} aria-label={tr("建筑状态图例", "Building status legend")}>
        <span data-mark="ready">{tr("待学", "Planned")}</span><span data-mark="done">{tr("本周有记录", "Activity this week")}</span>
        {stationKey.includes("3") && <span data-mark="overdue">{tr("逾期", "Overdue")}</span>}
      </div>}
      {cap && <div className={`${styles.comparisonKey} ${styles.stageKey}`}><span>{tr("所选周", "Selected week")}</span><span>{tr("上周同期", "Prior comparison")}</span></div>}
      {pulling && <div className={styles.pullFeedback} aria-hidden="true"><span>{tr("继续拖动", "Keep dragging")}</span><strong>{tr("松手切换", "Release to continue")}</strong><i /></div>}
      <div className={styles.camera} role="group" aria-label={tr("镜头控制", "Camera controls")}>
        <button type="button" onClick={() => changeZoom(1.18)} aria-label={tr("放大备考路线", "Zoom in on study route")}><Plus size={17} /></button>
        <button type="button" onClick={() => changeZoom(1/1.18)} aria-label={tr("缩小备考路线", "Zoom out on study route")}><Minus size={17} /></button>
        <button type="button" onClick={reset} aria-label={tr("复位视角", "Reset view")}><RotateCcw size={16} /></button>
      </div>
      {campusStations.map((site, i) => {
        const detail = training.find(item => item.id === site.id);
        const Icon = icons[i], id = 50 + i;
        return <button type="button" key={site.id} hidden={!startView} className={styles.stationPin} data-status={detail?.overdue ? "overdue" : detail?.state} data-suggested={site.id === suggestion}
          ref={element => { pinNodes.current[id] = element; const point = projections.current[id]; if (element && point) project(id, point.x, point.y, point.visible); }}
          style={{ "--thread-color": yarnColors[i] ?? "#916351" } as CSSProperties} onClick={() => openRoom(site.id)}
          aria-label={studyRoomNames[site.id][lang]} title={detail?.title} onPointerEnter={event => { if (event.pointerType !== "touch") previewStation(site.id); }}
          onPointerLeave={() => previewStation(null)} onFocus={() => previewStation(site.id)} onBlur={() => previewStation(null)}>
          <Icon size={16} aria-hidden="true" /><strong>{studyRoomNames[site.id][lang]}</strong>
          <b aria-hidden="true">{site.id === "vocabulary" ? tr("词汇","Words") : skillLabels[site.id][lang]}</b><i aria-hidden="true" />
        </button>;
      })}
      {recommendationTitle && <button type="button" hidden={!startView} className={styles.folioCard}
        ref={element => { pinNodes.current[55] = element; const point = projections.current[55]; if (element && point) project(55, point.x, point.y, point.visible); }}
        onClick={() => { setPendingOnly(false); go(1, true, todayNode ? { node: todayNode, week: targetWeek } : undefined); }}>
        <span>{tr("定位当前任务", "Locate the next task")}</span><strong>{recommendationTitle}</strong>
      </button>}
      {week.nodes.map((item, i) => {
        const Icon = icons[Math.floor(i / 7)];
        return <button key={i} type="button" className={styles.pin} hidden={!gardening || (pendingOnly && !item.pending)} data-branch={item.skill === category} data-status={item.status}
          data-pending={Boolean(item.pending)} aria-current={item.date === week.today ? "date" : undefined}
          ref={element => { pinNodes.current[i] = element; const point = projections.current[i]; if (element && point) project(i, point.x, point.y, point.visible); }}
          style={{ "--thread-color": yarnColors[Math.floor(i / 7)] } as CSSProperties}
          aria-label={`${skillLabels[item.skill][lang]} ${dayName(item)} ${dayStatus(item)}`} aria-pressed={i === dayIndex}
          aria-controls={detailId} onClick={() => choose(item)}><Icon size={13} aria-hidden="true" /><span>{Number(item.date.slice(-2))}</span></button>;
      })}
      {yarnSkills.map((skill, i) => <button type="button" key={skill} hidden={!gardening} className={`${styles.pin} ${styles.rowLabel}`} aria-pressed={skill === category}
        ref={element => { const id = 38 + i; pinNodes.current[id] = element; const point = projections.current[id]; if (element && point) project(id, point.x, point.y, point.visible); }}
        style={{ "--thread-color": yarnColors[i] } as CSSProperties} onClick={() => { setCategory(skill); setFocusBranch(true); }}>{skillLabels[skill][lang]}</button>)}
      {axisDays.map((item, i) => <button type="button" key={`column-${item.id}`}
        hidden={!(gardening && !pendingOnly) && !cap} className={`${styles.pin} ${styles.axisDate}`} aria-current={item.date === week.today ? "date" : undefined}
        ref={element => { const id = 42 + i; pinNodes.current[id] = element; const point = projections.current[id]; if (element && point) project(id, point.x, point.y, point.visible); }}
        aria-label={`${skillLabels[item.skill][lang]} ${dayName(item)}`} onClick={() => cap ? openRecapDay(item) : choose(item)}>{tr(["一","二","三","四","五","六","日"][i], ["M","T","W","T","F","S","S"][i])}</button>)}
      <button type="button" hidden={!gardening} className={`${styles.pin} ${styles.hub}`} aria-pressed={dayIndex === 28} aria-controls={detailId}
        ref={element => { pinNodes.current[28] = element; const point = projections.current[28]; if (element && point) project(28, point.x, point.y, point.visible); }}
        onClick={chooseWords} aria-label={tr("词汇复习", "Vocabulary review")}><Sprout size={18} /></button>
      {week.subjects.map(({ skill, activeDays }, i) => {
        const Icon = icons[i], index = i + 30;
        return <button type="button" key={skill} hidden={!cap} className={`${styles.pin} ${styles.recapPin}`} aria-pressed={skill === recapSkill}
          ref={element => { pinNodes.current[index] = element; const point = projections.current[index]; if (element && point) project(index, point.x, point.y, point.visible); }}
          style={{ "--thread-color": yarnColors[i] } as CSSProperties} aria-label={tr(`${skillLabels[skill].zh}，${activeDays} 天有提交`, `${skillLabels[skill].en}: ${activeDays} days with submissions`)}
          onClick={() => { onSubject(skill); revealDetails(); }}><Icon size={15} aria-hidden="true" /><span>{skillLabels[skill][lang]}</span><small>{activeDays}/{elapsedDays}</small></button>;
      })}
      <button ref={handle} type="button" hidden={cap || Boolean(room)} disabled={pending && !pulling} className={styles.handle}
        onPointerDown={beginPull} onDragStart={event => event.preventDefault()}
        onClick={event => {
          if (event.detail !== 0 || transition.current || target.current >= 2) return;
          stageBox.current?.focus({ preventScroll: true });
          if (target.current === 0) setPendingOnly(false);
          go(target.current + 1, true, target.current === 0 && todayNode ? { node: todayNode, week: targetWeek } : undefined);
        }}>
        <span><ArrowRight size={17} aria-hidden="true" /></span><strong>{handleText}</strong>
      </button>
      {room && roomDetail && <button ref={roomAction} type="button" className={styles.roomAction} disabled={!roomReady || usingInstrument} onClick={useInstrument}>
        {usingInstrument ? tr("正在打开…", "Opening…") : tr(...studyRoomNames[room].tool)}<ArrowUpRight size={16} />
      </button>}
    </div>
    <div className={styles.controls}>
      {room ? <button type="button" className="text-action" onClick={closeRoom}><ArrowLeft size={15} />{roomOrigin === "garden" ? tr("返回原日期", "Return to date") : tr("返回备考档案", "Return to folio")}</button>
      : <div className={styles.phases} role="group" aria-label={tr("切换备考视图", "Choose study view")}>
        {phases.map((name, i) => <button type="button" key={name} aria-pressed={name === shown && !pending} onClick={() => go(i)}>{labels[i]}</button>)}
      </div>}
      {!gardening && !cap && !room && <button type="button" className={styles.todayShortcut} disabled={pending}
        onClick={() => { setPendingOnly(false); go(1, true, todayNode ? { node: todayNode, week: targetWeek } : undefined); }}>
        {todayNode ? tr("定位当前任务", "Find next task") : tr("查看进度日历", "View study calendar")}<ArrowRight size={15} />
      </button>}
      {cap && !room && <button type="button" className="text-action" onClick={openProgress}>{tr("查看详细进度", "View detailed progress")}<ArrowUpRight size={15} /></button>}
      {roomDetail && <small>{roomDetail.id === "vocabulary" ? tr(`${due} 个到期词`, `${due} words due`) : tr(`本周提交 ${roomDetail.submitted} 次`, `${roomDetail.submitted} submissions this week`)}</small>}
    </div>
    {startView && <details className={styles.stationDirectory}>
      <summary>{tr("学习空间目录", "Study spaces")}</summary>
      <div>{campusStations.map(site => <button type="button" className="text-action" key={site.id} onClick={() => openRoom(site.id)}>{studyRoomNames[site.id][lang]}<ArrowRight size={14} /></button>)}</div>
    </details>}
    {(gardening || cap) && <div className={styles.weekBar} role="group" aria-label={tr("浏览学习周", "Browse study weeks")}>
      <button type="button" disabled={!canGoBack} onClick={() => onWeek(-1)} aria-label={tr("上一周", "Previous week")}><ChevronLeft size={18} /></button>
      <span><CalendarDays size={15} aria-hidden="true" />{currentWeek ? tr("本周", "This week") : tr("历史周", "Past week")} <strong>{range(week.weekStart, week.weekEnd)}</strong></span>
      <button type="button" disabled={!canGoForward} onClick={() => onWeek(1)} aria-label={tr("下一周", "Next week")}><ChevronRight size={18} /></button>
      {canGoForward && <button type="button" className={styles.currentWeek} onClick={() => onWeek(0)}>{tr("回到本周", "This week")}</button>}
    </div>}
    {gardening && <div className={styles.gardenIndex}>
      <div className={styles.skills} role="group" aria-label={tr("按科目查看", "Browse by skill")}>
        {yarnSkills.map((skill, i) => <button type="button" key={skill} aria-pressed={skill === category}
          style={{ "--thread-color": yarnColors[i] } as CSSProperties} onClick={() => { setCategory(skill); setFocusBranch(true); }}>{skillLabels[skill][lang]}</button>)}
        <button type="button" aria-pressed={dayIndex === 28} onClick={chooseWords}>{tr("词汇", "Vocabulary")}</button>
        <button type="button" className={styles.pendingFilter} aria-pressed={pendingOnly} onClick={() => { if (!pendingOnly && day && !day.pending) onNode(); setPendingOnly(!pendingOnly); }}>
          {tr("只看待办", "Pending only")}
        </button>
      </div>
      <div className={styles.days} role="group" aria-label={tr("按日期浏览节点", "Browse nodes by day")} onKeyDown={event => {
        const buttons = [...event.currentTarget.querySelectorAll("button")];
        const index = buttons.indexOf(event.target as HTMLButtonElement);
        if (index < 0) return;
        const next = ({ ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: buttons.length - 1 } as Record<string, number>)[event.key];
        if (next === undefined) return;
        event.preventDefault(); buttons[clamp(next, 0, buttons.length - 1)]?.focus();
      }}>
        {selectedDays.map(item => <button type="button" key={item.id} data-status={item.status}
          ref={element => { if (element) dateButtons.current.set(item.id, element); else dateButtons.current.delete(item.id); }}
          aria-current={item.date === week.today ? "date" : undefined} aria-pressed={node === item.id} aria-controls={detailId} onClick={() => choose(item)}>
          <i aria-hidden="true" /><span>{dayName(item)}</span><small>{dayStatus(item)}</small>
        </button>)}
        {!selectedDays.length && <p>{tr("这个科目在所选周没有待办。", "No pending tasks for this skill in the selected week.")}</p>}
      </div>
      <div className={styles.detail} id={detailId} ref={details} onKeyDown={event => { if (event.key === "Escape") closeDetails(); }}>
        {day ? <>
          <div className={styles.detailHead}><div><h4>{skillLabels[day.skill][lang]} · {dayName(day)}</h4><small>{dayStatus(day)}</small></div><button type="button" className={styles.dismiss} onClick={closeDetails} aria-label={tr("收起节点详情", "Close node details")}><X size={17} /></button></div>
          {day.tasks.length + day.attempts.length === 0 && <p>{day.status === "future" ? tr("还未到这一天，可以先查看课程或题组。", "This day is upcoming. You can browse the available practice sets.") : tr("这一天没有该科目的任务或提交。", "No planned or submitted work for this skill on this day.")}</p>}
          {(day.tasks.length > 0 || day.attempts.length > 0) && <ul>
            {day.tasks.map(taskRow)}
            {day.attempts.map(attempt => {
              const title = materials.find(m => m.id === attempt.material_id)?.title ?? skillLabels[attempt.skill][lang];
              return <li key={attempt.id}>
                {attempt.purged_at ? <strong>{title}</strong> : <button type="button" className="text-link" onClick={() => openReview(attempt.id)}>{title}<ArrowUpRight size={15} /></button>}
                <small>{attempt.purged_at ? tr("历史摘要", "Archived summary") : tr("复盘", "Review")} · {Math.ceil(attempt.duration_seconds / 60)} min</small>
              </li>;
            })}
          </ul>}
          <div className={styles.links}><button type="button" className="text-action" onClick={() => openPractice(day.skill)}>{tr("选择该科题组", "Choose a practice set")}<ArrowUpRight size={15} /></button>
            <button type="button" className="text-action" onClick={() => openRoom(day.skill)}>{tr(`去${studyRoomNames[day.skill].zh}`, `Visit the ${studyRoomNames[day.skill].en}`)}<ArrowRight size={15} /></button></div>
        </> : dayIndex === 28 ? <>
          <div className={styles.detailHead}><h4>{tr("词汇复习", "Vocabulary review")}</h4><button type="button" className={styles.dismiss} onClick={closeDetails} aria-label={tr("收起节点详情", "Close node details")}><X size={17} /></button></div>
          <p>{tr(`当前到期 ${due} 个词 · 所选周拼写 ${week.spelling} 轮`, `${due} words due now · ${week.spelling} spelling rounds in the selected week`)}</p>
          {week.vocabularyTasks.length > 0 && <ul>{week.vocabularyTasks.map(taskRow)}</ul>}
          <div className={styles.links}><button type="button" className="text-action" onClick={openWords}>{tr("进入词汇复习", "Review vocabulary")}<ArrowUpRight size={15} /></button>
            <button type="button" className="text-action" onClick={() => openRoom("vocabulary")}>{tr("去词汇档案室", "Visit the word archive")}<ArrowRight size={15} /></button></div>
        </> : <p>{tr("选择一个日期，查看该科的任务、提交与复盘。", "Choose a date to see tasks, submissions and review for this skill.")}</p>}
      </div>
    </div>}
    {cap && <div className={styles.recap}>
      <div><CalendarDays size={20} /><h4>{tr("同周期学习对照", "Matched week comparison")}</h4></div>
      <p className={styles.comparisonKey}><span>{tr("彩色为所选周", "Colour: selected week")}</span><span>{tr("灰蓝为上周同期", "Blue-gray: prior comparison")}</span></p>
      <p>{range(week.weekStart, week.cutoff)} {tr("对照", "vs")} {range(week.previous.start, week.previous.end)}</p>
      {week.submitted + week.completed === 0 && <p>{tr("所选时间还没有提交或任务完成记录。", "This period has no submissions or completed tasks yet.")}{" "}
        <button type="button" className="text-link" onClick={() => go(1)}>{tr("查看本周的学习安排", "View the study calendar")}</button>
      </p>}
      <dl><div><dt>{tr("已提交", "Submissions")}</dt><dd>{week.submitted}</dd><small>{tr("较同期", "vs prior")} {delta(week.submitted, week.previous.submitted)}</small></div>
        <div><dt>{tr("练习分钟", "Minutes practised")}</dt><dd>{week.minutes}</dd><small>{tr("较同期", "vs prior")} {delta(week.minutes, week.previous.minutes)}</small></div>
        <div><dt>{tr("所选周完成任务", "Tasks complete")}</dt><dd>{week.completed}<span>/{week.planned}</span></dd></div></dl>
      <div className={`${styles.skills} ${styles.recapSkills}`} role="group" aria-label={tr("选择回顾科目", "Choose a skill to review")}>
        {week.subjects.map(({ skill }, i) => <button type="button" key={skill} aria-pressed={skill === recapSkill}
          style={{ "--thread-color": yarnColors[i] } as CSSProperties} onClick={() => onSubject(skill)}>{skillLabels[skill][lang]}</button>)}
      </div>
      <div className={styles.recapDetail} ref={details} aria-live="polite">
        <p><strong>{skillLabels[recapSkill][lang]}</strong> · {tr(`${recap.activeDays} 天有提交（上周同期 ${recap.priorDays} 天） · ${recap.attempts.length} 份练习 · 完成 ${recap.completed}/${recap.planned} 项任务`,
          `${recap.activeDays} days with submissions (${recap.priorDays} before) · ${recap.attempts.length} practice records · ${recap.completed}/${recap.planned} tasks complete`)}</p>
        <div className={`${styles.days} ${styles.recapDays}`} role="group" aria-label={tr("查看该科每日记录", "View this skill by day")}>
          {recap.days.map(item => <button type="button" key={item.id} data-status={item.status} onClick={() => openRecapDay(item)}><i aria-hidden="true" /><span>{dayName(item)}</span><small>{dayStatus(item)}</small></button>)}
        </div>
        <div>
          {recap.nextTask && <button type="button" className="text-action" onClick={() => startTask(recap.nextTask!)}>{recap.nextTask.title}<ArrowUpRight size={15} /></button>}
          {lastReview && <button type="button" className="text-action" onClick={() => openReview(lastReview.id)}>{tr("复盘最近一次", "Review latest submission")}<ArrowUpRight size={15} /></button>}
          {!recap.nextTask && <button type="button" className="text-action" onClick={() => openPractice(recapSkill)}>{tr("打开该科题组", "Open this skill’s practice sets")}<ArrowUpRight size={15} /></button>}
        </div>
        {recap.nextTask && taskErrors[recap.nextTask.id] && <span role="alert">{taskErrors[recap.nextTask.id]}</span>}
      </div>
    </div>}
  </section>;
}
