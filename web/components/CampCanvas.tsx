"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FIRE_STATE_LABEL } from "@/lib/labels";
import { idleSceneFrame, SCENE_SIZE, SEATS, SELF_SEAT, sceneNamePosition, scenePlacement } from "@/lib/scene/layout";
import { renderScene } from "@/lib/scene/render";
import type { Seating } from "@/lib/scene/seating";
import {
  completionSceneFrame,
  COMPLETION_TOTAL_MS,
  fireStateAt,
  type CompletionAnimation,
} from "@/lib/scene/timeline";
import type { CampMember, FireState } from "@/lib/tasks";
import styles from "./CampCanvas.module.css";

const IDLE_MIN_DELAY_MS = 1200;
const IDLE_MAX_DELAY_MS = 2600;
const BLINK_MS = 150;
const HIDDEN_NAME = "名前を整えています";

interface CampCanvasProps {
  fireState: FireState;
  animation: CompletionAnimation | null;
  onAnimationEnd: () => void;
  seating: Seating;
  selfId: string | null;
  members: readonly CampMember[];
  onReport: (userId: string) => void;
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function CampCanvas({ fireState, animation, onAnimationEnd, seating, selfId, members, onReport }: CampCanvasProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const safeAreaRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<{ width: number; height: number; availableWidth: number }>({ ...SCENE_SIZE, availableWidth: SCENE_SIZE.width });
  const viewportRef = useRef(viewport);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tick, setTick] = useState(0);
  const [blinking, setBlinking] = useState(false);
  const tickRef = useRef(0);
  const onEndRef = useRef(onAnimationEnd);
  const occupiedSeats = useMemo(() => seating.seated.map((person) => person.seat), [seating]);
  const kinds = useMemo(() => ({
    ...Object.fromEntries(seating.seated.map(({ userId, seat }) =>
      [seat, members.find((member) => member.user_id === userId)?.buddy_kind ?? "fox"])),
    [SELF_SEAT]: members.find((member) => member.user_id === selfId)?.buddy_kind ?? "fox",
  }), [seating, members, selfId]);
  const kindsRef = useRef(kinds);
  const occupiedRef = useRef(occupiedSeats);

  useEffect(() => {
    kindsRef.current = kinds;
    viewportRef.current = viewport;
    onEndRef.current = onAnimationEnd;
    tickRef.current = tick;
    occupiedRef.current = occupiedSeats;
  });

  useEffect(() => {
    const stage = stageRef.current;
    const safeArea = safeAreaRef.current;
    if (!stage || !safeArea) return;
    const observer = new ResizeObserver(() => {
      setViewport({ width: stage.clientWidth, height: stage.clientHeight, availableWidth: safeArea.clientWidth });
    });
    observer.observe(stage);
    observer.observe(safeArea);
    return () => observer.disconnect();
  }, []);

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
      renderScene(canvasRef.current, idleSceneFrame({ fireState, tick, blinking, occupiedSeats }), viewport, kinds);
    }
  }, [animation, fireState, tick, blinking, occupiedSeats, viewport, kinds]);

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
        renderScene(
          canvasRef.current,
          completionSceneFrame(animation, elapsed, tickRef.current, occupiedRef.current),
          viewportRef.current,
          kindsRef.current,
        );
      }
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [animation]);

  const placement = scenePlacement(viewport.width, viewport.height, viewport.availableWidth);
  const label = animation ? fireStateAt(animation, COMPLETION_TOTAL_MS) : fireState;
  const nicknameOf = (userId: string) => members.find((member) => member.user_id === userId)?.nickname;
  const nameOf = (userId: string) => members.find((member) => member.user_id === userId)?.nickname ?? HIDDEN_NAME;

  return (
    <div className={styles.scene}>
      <div ref={stageRef} className={styles.stage}>
        <div ref={safeAreaRef} className={styles.safeArea} aria-hidden="true" />
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          role="img"
          aria-label={`みんなの焚き火。火の状態は${FIRE_STATE_LABEL[label]}です。`}
          // 演出中に押すと飛ばせる
          onClick={() => {
            if (animation) onAnimationEnd();
          }}
        />
        <div className={styles.names} aria-label="焚き火を囲む相棒">
          {seating.seated.map(({ userId, seat }) => {
            const style = sceneNamePosition(SEATS[seat], placement);
            if (userId === selfId || !nicknameOf(userId)) {
              return (
                <span
                  key={userId}
                  style={style}
                  title={nameOf(userId)}
                  className={userId === selfId ? `${styles.name} ${styles.self}` : styles.name}
                >
                  {nameOf(userId)}
                </span>
              );
            }
            // 他の人の名前を押すと、通報の確認を出す
            return (
              <button
                key={userId}
                style={style}
                title={nameOf(userId)}
                type="button"
                className={`${styles.name} ${styles.nameButton}`}
                aria-label={`${nameOf(userId)}の名前を通報する`}
                onClick={() => onReport(userId)}
              >
                {nameOf(userId)}
              </button>
            );
          })}
        </div>
      </div>
      {seating.overflowCount > 0 ? <p className={styles.others}>ほか{seating.overflowCount}人</p> : null}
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
