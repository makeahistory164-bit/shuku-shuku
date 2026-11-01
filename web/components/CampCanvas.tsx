"use client";

import { useEffect, useRef, useState } from "react";
import { FIRE_STATE_LABEL } from "@/lib/labels";
import { idleSceneFrame, SCENE_SIZE } from "@/lib/scene/layout";
import { renderScene } from "@/lib/scene/render";
import {
  completionSceneFrame,
  COMPLETION_TOTAL_MS,
  fireStateAt,
  type CompletionAnimation,
} from "@/lib/scene/timeline";
import type { FireState } from "@/lib/tasks";
import styles from "./CampCanvas.module.css";

const IDLE_MIN_DELAY_MS = 1200;
const IDLE_MAX_DELAY_MS = 2600;
const BLINK_MS = 150;

interface CampCanvasProps {
  fireState: FireState;
  animation: CompletionAnimation | null;
  onAnimationEnd: () => void;
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function CampCanvas({ fireState, animation, onAnimationEnd }: CampCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tick, setTick] = useState(0);
  const [blinking, setBlinking] = useState(false);
  const tickRef = useRef(0);
  const onEndRef = useRef(onAnimationEnd);

  useEffect(() => {
    onEndRef.current = onAnimationEnd;
    tickRef.current = tick;
  });

  useEffect(() => {
    // 動きを減らす設定の人には、静止した焚き火を見せる
    if (prefersReducedMotion()) return;

    let timer: ReturnType<typeof setTimeout>;
    let blinkTimer: ReturnType<typeof setTimeout>;

    const schedule = () => {
      const delay = IDLE_MIN_DELAY_MS + Math.random() * (IDLE_MAX_DELAY_MS - IDLE_MIN_DELAY_MS);
      timer = setTimeout(() => {
        setTick((value) => value + 1);
        setBlinking(true);
        blinkTimer = setTimeout(() => setBlinking(false), BLINK_MS);
        schedule();
      }, delay);
    };
    schedule();

    return () => {
      clearTimeout(timer);
      clearTimeout(blinkTimer);
    };
  }, []);

  // 待機中は変化があったときだけ描くので、電力消費を抑えられる
  useEffect(() => {
    if (!animation && canvasRef.current) {
      renderScene(canvasRef.current, idleSceneFrame({ fireState, tick, blinking }));
    }
  }, [animation, fireState, tick, blinking]);

  useEffect(() => {
    if (!animation) return;
    if (prefersReducedMotion()) {
      onEndRef.current();
      return;
    }

    // 裏のタブでは止まるが、経過時間で判定するので、戻ったときに最終状態になる
    const startedAt = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      const elapsed = now - startedAt;
      if (elapsed >= COMPLETION_TOTAL_MS) {
        onEndRef.current();
        return;
      }
      if (canvasRef.current) {
        renderScene(canvasRef.current, completionSceneFrame(animation, elapsed, tickRef.current));
      }
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [animation]);

  const label = animation ? fireStateAt(animation, COMPLETION_TOTAL_MS) : fireState;

  return (
    <div className={styles.scene}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        style={{ aspectRatio: `${SCENE_SIZE.width} / ${SCENE_SIZE.height}` }}
        role="img"
        aria-label={`焚き火と相棒。火の状態は${FIRE_STATE_LABEL[label]}です。`}
        // 演出中に押すと飛ばせる
        onClick={() => {
          if (animation) onAnimationEnd();
        }}
      />
      <p className={styles.caption} aria-live="polite">
        {animation
          ? animation.relit
            ? "種火がゆっくり大きくなりました。"
            : "薪が火になりました。"
          : ""}
      </p>
    </div>
  );
}
