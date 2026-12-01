"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Disc3 } from "lucide-react";
import type { Language } from "@/lib/types";
import { validSegments, type AudioSegment } from "@/lib/review";
import { InlineMessage } from "./learning-ui";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export function ListeningPlayer({ src, language, onStatus, onRetry, segments = [], recordedDuration = 0, allowRange = true }: {
  src: string; language: Language; onStatus?: (ready: boolean) => void; onRetry?: () => void;
  segments?: AudioSegment[];
  recordedDuration?: number;
  allowRange?: boolean;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  const [speed, setSpeed] = useState(1), [loop, setLoop] = useState(false);
  const [time, setTime] = useState(0), [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const total = duration || Math.max(recordedDuration, time);
  const [segmentIndex, setSegmentIndex] = useState<number | null>(null);
  const [segmentLoop, setSegmentLoop] = useState(false);
  const [markers, setMarkers] = useState<{ start?: number; end?: number }>({});
  const [manualLoop, setManualLoop] = useState(false);
  const ranges = validSegments(segments, duration);
  const active = segmentIndex === null ? undefined : ranges[segmentIndex];
  const manual = allowRange && markers.start !== undefined && markers.end !== undefined &&
    markers.end <= total && markers.end - markers.start >= .25 ? { start: markers.start, end: markers.end } : undefined;
  const playingRange = allowRange ? (manualLoop ? manual : segmentLoop ? active : undefined) : undefined;
  const visibleRange = allowRange ? manual ?? active : undefined;
  const label = (zh: string, en: string) => language === "zh" ? zh : en;
  useEffect(() => {
    setFailed(false); setTime(0); setDuration(0); setPlaying(false); setSegmentIndex(null); setSegmentLoop(false); setManualLoop(false); setMarkers({});
  }, [src, retry]);
  useEffect(() => { if (!allowRange) { setManualLoop(false); setSegmentLoop(false); } }, [allowRange]);
  function updateTime(media: HTMLAudioElement) {
    if (playingRange && media.currentTime >= playingRange.end && !media.ended) media.currentTime = playingRange.start;
    setTime(media.currentTime);
  }
  return <div className="listening-controls town-tape-deck" data-playing={playing}>
    <div className="tape-status" role="status"><Disc3 size={17} aria-hidden="true" />
      {playing ? label("正在播放", "Playing") : time > 0 ? label("播放已暂停", "Playback paused") : label("录音播放台", "Audio deck")}
      {playingRange && <small>{clock(playingRange.start)}–{clock(playingRange.end)}</small>}
    </div>
    <audio ref={audio} key={`${src}:${retry}`} controls src={src} loop={loop && !playingRange} preload="metadata" className="audio-player"
      aria-label={label("练习录音", "Practice recording")}
      onPlaying={() => setPlaying(true)}
      onWaiting={() => setPlaying(false)}
      onPause={() => setPlaying(false)}
      onSeeked={event => {
        const media = event.currentTarget;
        if (playingRange && (media.currentTime < playingRange.start || media.currentTime >= playingRange.end)) {
          setManualLoop(false); setSegmentLoop(false);
        }
        setTime(media.currentTime);
      }}
      onLoadedMetadata={event => {
        event.currentTarget.playbackRate = speed;
        setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0);
        setFailed(false);
        onStatus?.(true);
      }}
      onDurationChange={event => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
      onTimeUpdate={event => updateTime(event.currentTarget)}
      onEnded={event => {
        setPlaying(false);
        if (!playingRange) return;
        const media = event.currentTarget;
        media.currentTime = playingRange.start;
        void media.play().catch(() => undefined);
      }}
      onError={() => { setFailed(true); setPlaying(false); onStatus?.(false); }} />
    {total > 0 && !failed && <div className="route-audio-timeline">
      <div className="town-tape-track" aria-hidden="true" style={{
        "--playhead": `${Math.min(100, time / total * 100)}%`,
        "--cue-start": `${(visibleRange?.start ?? 0) / total * 100}%`,
        "--cue-end": `${(visibleRange?.end ?? 0) / total * 100}%`,
      } as CSSProperties}><span /></div>
      <label className="route-audio-seek">{label("播放位置", "Playback position")}
        <input type="range" min={0} max={total} step="0.1" value={Math.min(time, total)}
          aria-valuetext={`${clock(time)} / ${clock(total)}`}
          onChange={event => {
            const next = event.target.valueAsNumber;
            if (audio.current) audio.current.currentTime = next;
            if (playingRange && (next < playingRange.start || next >= playingRange.end)) { setSegmentLoop(false); setManualLoop(false); }
            setTime(next);
          }} />
      </label>
      <small>{clock(time)} / {clock(total)}</small>
      {ranges.length > 0 && <div className="route-audio-segments">
        {ranges.map((segment, index) => <button className="button secondary small" type="button" key={`${segment.start}-${index}`}
          aria-pressed={segmentIndex === index} onClick={() => {
            const media = audio.current;
            if (!media) return;
            media.currentTime = segment.start;
            setTime(segment.start);
            setSegmentIndex(index);
            setManualLoop(false);
          }}>
          {label(`片段 ${index + 1}`, `Segment ${index + 1}`)} · {clock(segment.start)}
        </button>)}
        {active && <label className="checkbox-label"><input type="checkbox" checked={segmentLoop} onChange={event => {
          setSegmentLoop(event.target.checked);
          setManualLoop(false);
          const media = audio.current;
          if (event.target.checked && media && (media.currentTime < active.start || media.currentTime >= active.end)) media.currentTime = active.start;
        }} />{label("循环选中片段", "Loop the selected segment")}</label>}
      </div>}
      {allowRange && <div className="town-tape-markers">
        <button type="button" className="button secondary small" onClick={() => {
          setManualLoop(false);
          const next = Math.min(total, audio.current?.currentTime ?? time);
          setMarkers(previous => ({ start: next, end: previous.end && previous.end > next ? previous.end : undefined }));
        }}>{label("设起点 A", "Set point A")}{markers.start !== undefined ? ` · ${clock(markers.start)}` : ""}</button>
        <button type="button" className="button secondary small" onClick={() => {
          setManualLoop(false);
          setMarkers(previous => ({ ...previous, end: Math.min(total, audio.current?.currentTime ?? time) }));
        }}>{label("设终点 B", "Set point B")}{markers.end !== undefined ? ` · ${clock(markers.end)}` : ""}</button>
        <button type="button" className="button secondary small" aria-pressed={manualLoop} disabled={!manual}
          onClick={() => {
            if (!manual || !audio.current) return;
            setSegmentLoop(false);
            setManualLoop(!manualLoop);
            if (!manualLoop) audio.current.currentTime = manual.start;
          }}>{label("循环 A–B", "Loop A–B")}</button>
      </div>}
    </div>}
    {failed && <InlineMessage error><p>{label("音频未能载入，可能是网络中断、链接过期或格式不受支持。", "Audio could not load. Check your connection; the link may have expired or the format may be unsupported.")}</p>
      <button className="button secondary" onClick={() => { setFailed(false); onStatus?.(false); setRetry(value => value + 1); onRetry?.(); }}>{label("重试加载音频", "Retry audio")}</button></InlineMessage>}
    <label>{label("播放速度", "Playback speed")}<select value={speed} onChange={event => { const value = Number(event.target.value); setSpeed(value); if (audio.current) audio.current.playbackRate = value; }}>{[.75,1,1.25,1.5,2].map(value => <option key={value} value={value}>{value}×</option>)}</select></label>
    <label className="checkbox-label"><input type="checkbox" checked={loop} onChange={event => setLoop(event.target.checked)}/>{label("循环播放", "Loop audio")}</label>
  </div>;
}
