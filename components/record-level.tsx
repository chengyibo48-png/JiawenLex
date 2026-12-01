"use client";

import { useEffect, useRef } from "react";

export function RecordLevel({ stream }: { stream: MediaStream }) {
  const display = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = display.current;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    if (!element || !window.AudioContext) return;
    let audio: AudioContext;
    try { audio = new AudioContext(); } catch { return; }
    const source = audio.createMediaStreamSource(stream);
    const input = audio.createAnalyser();
    input.fftSize = 256;
    input.smoothingTimeConstant = .76;
    source.connect(input);
    const values = new Uint8Array(input.frequencyBinCount);
    const bars = Array.from(element.querySelectorAll("i"));
    let frame = 0;
    let active = true;
    function schedule() {
      if (active && !frame && !document.hidden && !reduce.matches && audio.state === "running") frame = requestAnimationFrame(draw);
    }
    function draw() {
      frame = 0;
      input.getByteFrequencyData(values);
      bars.forEach((bar, index) => {
        const start = 1 + index * 3;
        const energy = (values[start] + values[start + 1] + values[start + 2]) / (3 * 255);
        bar.style.transform = `scaleY(${.12 + energy * .88})`;
      });
      schedule();
    }
    function refresh() {
      if (document.hidden || reduce.matches) {
        cancelAnimationFrame(frame);
        frame = 0;
        bars.forEach(bar => bar.style.removeProperty("transform"));
      } else schedule();
    }
    document.addEventListener("visibilitychange", refresh);
    reduce.addEventListener("change", refresh);
    audio.addEventListener("statechange", refresh);
    void audio.resume().catch(() => undefined);
    schedule();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      source.disconnect();
      input.disconnect();
      document.removeEventListener("visibilitychange", refresh);
      reduce.removeEventListener("change", refresh);
      audio.removeEventListener("statechange", refresh);
      void audio.close().catch(() => undefined);
    };
  }, [stream]);
  return <div className="route-record-level" ref={display} aria-hidden="true">{Array.from({ length: 12 }, (_, index) => <i key={index} />)}</div>;
}
