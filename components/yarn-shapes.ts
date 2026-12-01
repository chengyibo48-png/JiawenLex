import type { StudyRoom, YarnStage } from "@/lib/workspace-location";

export type Point = [x: number, y: number, z: number];
export type CameraPose = { yaw: number; pitch: number; zoom: number; offsetX?: number; offsetZ?: number };
export type YarnFrame = {
  progress: number; pull: [number, number]; grip: [number, number] | null; camera: CameraPose;
  selected: number; todayColumn: number; states: number[]; capSelection: number; activity: number[]; prior: number[];
  stationStates: number[]; room: StudyRoom | null; roomMix: number; suggested: StudyRoom | null; effectAge: number; instrument: number;
  recommendation: number; recommendationTitle: string; archived: number; ambient: number;
};
export type YarnRenderer = { paint: (frame: YarnFrame) => void; dispose: () => void; pick?: (x: number, y: number) => StudyRoom | null };
export type Project = (index: number, x: number, y: number, visible: boolean) => void;

export const phases = ["ball", "garden", "cap"] as const satisfies readonly YarnStage[];
export const yarnColors = ["#387b9f", "#a34d3d", "#756197", "#337b68"];
export const campusStations = [
  { id: "listening", point: [-3.06, .15, -.90], turn: .06 },
  { id: "reading", point: [-1.86, .15, .84], turn: -.12 },
  { id: "writing", point: [-.48, .15, -1.17], turn: .12 },
  { id: "speaking", point: [2.26, .15, -1.02], turn: -.20 },
  { id: "vocabulary", point: [2.88, .15, .92], turn: -.10 },
] as const satisfies readonly { id: StudyRoom; point: Point; turn: number }[];
export const plaza: Point = [.36, .15, .58];
export const rowCenters = [-1.56, -.53, .50, 1.53];
export const folioTabs: Point[] = Array.from({ length: 5 }, (_, index) => [-2.84 + index * 1.42, .49, -1.86]);
export const folioPocket: Point = [2.18, .52, .79];
export const cameraHomes: CameraPose[] = [
  { yaw: .16, pitch: .83, zoom: 1 }, { yaw: .025, pitch: 1.28, zoom: 1 }, { yaw: -.082, pitch: 1.18, zoom: 1 },
];

export const clamp = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function smooth(start: number, end: number, x: number) {
  const t = clamp((x - start) / (end - start));
  return t * t * (3 - 2 * t);
}
export const sceneTime = (p: number) => p <= 1 ? p * 1070 : 1070 + (p - 1) * 980;
export const sceneProgress = (ms: number) => ms <= 1070 ? ms / 1070 : 1 + (ms - 1070) / 980;

export function calendarX(index: number) { return -2.70 + index * .99; }
export const anchors: Point[] = Array.from({ length: 28 }, (_, i) => [calendarX(i % 7), .29, rowCenters[Math.floor(i / 7)]]);
anchors.push([-3.73, .33, 2.42]);
export const recapAnchors: Point[] = rowCenters.map(z => [-3.74, .25, z]);

export function folioCardPoint(index: number, progress: number): Point {
  const destination = anchors[index] ?? anchors[28];
  const extract = smooth(0, .24, progress);
  const unfold = smooth(.22, .94, progress);
  const archive = smooth(1.08, 1.93, progress);
  return [mix(folioPocket[0] + .54 * extract, destination[0], unfold),
    mix(folioPocket[1] + .50 * extract, .206, unfold) + Math.sin(Math.PI * unfold) * .94 + Math.sin(Math.PI * archive) * .33,
    mix(folioPocket[2] + .62 * extract, destination[2], unfold) - archive * .225];
}

// Intersect each screen ray with the same horizontal plane. Offsets are
// independent of renderer and account for movement of a pinch's midpoint.
export function zoomFolio(pose: CameraPose, zoom: number, unitsPerPixel: number,
  before: readonly [number, number], after: readonly [number, number], bound: number): CameraPose {
  const ratio = pose.zoom / zoom;
  const x = (before[0] - after[0] * ratio) * unitsPerPixel;
  const z = (before[1] - after[1] * ratio) * unitsPerPixel / Math.sin(pose.pitch);
  const a = Math.cos(pose.yaw), b = Math.sin(pose.yaw);
  return { ...pose, zoom,
    offsetX: clamp((pose.offsetX ?? 0) + x * a + z * b, -bound, bound),
    offsetZ: clamp((pose.offsetZ ?? 0) - x * b + z * a, -bound, bound) };
}

function initialPoint(i: number, t: number): Point {
  return approach(Math.floor(i / 7), (i % 7 + .09 + t * .82) / 7);
}

export function approach(station: number, distance: number): Point {
  const [x, , z] = campusStations[station].point;
  const t = clamp(distance), turn = Math.sin(t * Math.PI);
  return [mix(plaza[0], x, t) + turn * (station % 2 ? .18 : -.26), .166,
    mix(plaza[2], z + .75, t) + turn * (station % 2 ? -.15 : .22)];
}

function calendarPoint(i: number, t: number): Point {
  const [x, , z] = anchors[i];
  return [x + (t - .5) * .90, .202 + .027 * Math.sin(Math.PI * t), z + .16 + .06 * Math.sin(Math.PI * t)];
}

function comparisonPoint(i: number, t: number): Point {
  const [x, , z] = anchors[i];
  return [x + (t - .5) * .70, .223, z - .225];
}

export const yarnCurves = Array.from({ length: 28 }, (_, i) => [initialPoint, calendarPoint, comparisonPoint].map(make =>
  Array.from({ length: 40 }, (_, k) => make(i, k / 39))));

export function sceneWeights(progress: number) {
  const expand = smooth(0, 1, progress);
  const compare = smooth(1, 2, progress);
  return [1 - expand, expand * (1 - compare), compare] as const;
}

export function frameCamera(frame: YarnFrame, aspect: number) {
  const [training, calendar, comparison] = sceneWeights(frame.progress);
  const width = 10.22 * training + 10.28 * calendar + 10.15 * comparison;
  const height = 5.42 * training + 4.96 * calendar + 4.71 * comparison;
  const room = campusStations.find(station => station.id === frame.room);
  const close = room ? smooth(0, 1, frame.roomMix) * (1 - smooth(.06, .67, frame.progress)) : 0;
  const half = mix(Math.max(width / aspect, height) / 2, Math.max(3.6 / aspect, 2.85) / 2, close) / frame.camera.zoom;
  return { half, target: mix(.40 * training + .18 * (1 - training), .67, close),
    x: (room?.point[0] ?? 0) * close + (frame.camera.offsetX ?? 0),
    z: (room?.point[2] ?? 0) * close + (frame.camera.offsetZ ?? 0), close };
}

export function transfer(i: number, p: number): [number, number] {
  const delay = (i % 7) / 6;
  return [smooth(delay * .18, .79 + delay * .21, p), smooth(1 + (1 - delay) * .16, 1.84 + (1 - delay) * .16, p)];
}

export function transitionHandle(progress: number): Point {
  return [mix(3.18, 3.65, smooth(0, 1, progress)), mix(.44,.29,smooth(0,1,progress)), mix(1.55, 2.38, smooth(0, 1, progress))];
}
