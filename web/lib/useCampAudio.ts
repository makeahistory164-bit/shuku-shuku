"use client";

import { useEffect, useRef, useState } from "react";
import { CampAudio, type Sound } from "./audio";
import { timeOfDay } from "./timeOfDay";
import type { FireState } from "./tasks";

const STORAGE_KEY = "shuku-shuku-sound";

export function useCampAudio(fireState: FireState, ambient: number, sfx: number) {
  const [enabled, setEnabled] = useState(false);
  const [time, setTime] = useState(() => timeOfDay(0, 0));
  const engine = useRef<CampAudio | null>(null);
  const generation = useRef(0);

  async function turnOn() {
    const attempt = ++generation.current;
    try {
      const audio = engine.current ?? new CampAudio();
      engine.current = audio;
      await audio.enable();
      if (attempt === generation.current) setEnabled(true);
    } catch { setEnabled(false); }
  }

  useEffect(() => {
    const attempts = generation;
    const update = () => {
      const date = new Date();
      setTime(timeOfDay(date.getHours(), date.getMinutes()));
    };
    update();
    const interval = setInterval(update, 60000);
    let remembered = false;
    try { remembered = localStorage.getItem(STORAGE_KEY) === "on"; } catch { /* 保存できない端末はオフから始める */ }
    // iOS では指を置いただけでは音を出せないので、click とキーで始める
    const firstInteraction = () => {
      window.removeEventListener("click", firstInteraction);
      window.removeEventListener("keydown", firstInteraction);
      if (remembered) void turnOn();
    };
    window.addEventListener("click", firstInteraction);
    window.addEventListener("keydown", firstInteraction);
    return () => {
      attempts.current++;
      clearInterval(interval);
      window.removeEventListener("click", firstInteraction);
      window.removeEventListener("keydown", firstInteraction);
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);

  useEffect(() => {
    engine.current?.update(enabled, ambient, sfx, fireState, time);
  }, [enabled, ambient, sfx, fireState, time]);

  function toggle() {
    const next = !enabled;
    try { localStorage.setItem(STORAGE_KEY, next ? "on" : "off"); } catch { /* この画面では操作を続けられる */ }
    if (next) void turnOn();
    else {
      generation.current++;
      engine.current?.update(false, ambient, sfx, fireState, time);
      setEnabled(false);
    }
  }

  return { enabled, toggle, time, play: (sound: Sound) => engine.current?.play(sound), boost: () => engine.current?.boost() };
}
