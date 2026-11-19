"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { createIdleWatcher } from "@/lib/idleWatcher";

// 画面に触れないまま集中して作業する人もいるので、1回分の作業（25〜50分）が収まる長さにする
const IDLE_LIMIT_MS = 60 * 60 * 1000;
// 「まだ作業中ですか？」を出してから、反応がなければ休憩にするまでの時間
export const IDLE_GRACE_MS = 5 * 60 * 1000;
const UPDATE_EVENT = "camp-updated";
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "pointermove"] as const;
// 更新の知らせが続けて届いても、読み直しはこの間隔に1回まで
const UPDATE_MIN_INTERVAL_MS = 2000;
// 作業中であることをサーバーに伝える間隔。サーバーは3分途切れると作業中とみなさない
const HEARTBEAT_MS = 60 * 1000;

interface PresenceOptions {
  campId: string | null;
  selfId: string | null;
  onCampUpdated: () => void;
  // 作業中に定期的に呼ぶ／作業をやめたときに呼ぶ
  onHeartbeat: () => void;
  onStopped: () => void;
}

export type PresenceStatus = "connecting" | "connected" | "unauthorized" | "disconnected";

export function useCampPresence({ campId, selfId, onCampUpdated, onHeartbeat, onStopped }: PresenceOptions) {
  const [workingIds, setWorkingIds] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  const [idledOut, setIdledOut] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const activityRef = useRef<() => void>(() => {});
  const [status, setStatus] = useState<PresenceStatus>("connecting");
  const channelRef = useRef<RealtimeChannel | null>(null);
  const workingRef = useRef(false);
  const updatedRef = useRef(onCampUpdated);
  const heartbeatRef = useRef(onHeartbeat);
  const stoppedRef = useRef(onStopped);

  useEffect(() => {
    updatedRef.current = onCampUpdated;
    heartbeatRef.current = onHeartbeat;
    stoppedRef.current = onStopped;
  });

  useEffect(() => {
    if (!campId || !selfId) return;
    const supabase = createClient();

    // 知らせを間引き、最後の1回は必ず読み直す
    let lastRun = 0;
    let pending: ReturnType<typeof setTimeout> | null = null;
    const requestUpdate = () => {
      if (pending) return;
      const wait = Math.max(0, lastRun + UPDATE_MIN_INTERVAL_MS - Date.now());
      pending = setTimeout(() => {
        pending = null;
        lastRun = Date.now();
        updatedRef.current();
      }, wait);
    };

    const channel = supabase.channel(`camp:${campId}`, {
      config: { private: true, presence: { key: selfId } },
    });
    channelRef.current = channel;

    channel
      // join と leave は同じ人でも複数回届くので、全体の状態だけで表示を決める
      .on("presence", { event: "sync" }, () => setWorkingIds(Object.keys(channel.presenceState())))
      // 開いた後に増えたメンバーは一覧にまだいないので、誰かが来たら読み直す
      .on("presence", { event: "join" }, requestUpdate)
      // 知らせはサーバーだけが送れる（メンバーは Broadcast を送信できない）
      .on("broadcast", { event: UPDATE_EVENT }, requestUpdate)
      .subscribe((channelStatus, error) => {
        if (channelStatus === "SUBSCRIBED") {
          setStatus("connected");
          if (workingRef.current) void channel.track({ working: true });
          return;
        }
        if (channelStatus === "CHANNEL_ERROR" || channelStatus === "TIMED_OUT") {
          console.error("camp channel:", channelStatus, error?.message);
          // 権限がないときだけ再接続をやめる。一時的なエラーは自動の再接続に任せる
          if (error?.message.startsWith("Unauthorized")) {
            setStatus("unauthorized");
            void supabase.removeChannel(channel);
            channelRef.current = null;
          } else {
            setStatus("disconnected");
          }
        }
      });

    return () => {
      if (pending) clearTimeout(pending);
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [campId, selfId]);

  const stop = useCallback((byIdle: boolean) => {
    workingRef.current = false;
    setWorking(false);
    setConfirming(false);
    setIdledOut(byIdle);
    void channelRef.current?.untrack();
    stoppedRef.current();
  }, []);

  const start = useCallback(() => {
    workingRef.current = true;
    setWorking(true);
    setIdledOut(false);
    void channelRef.current?.track({ working: true });
  }, []);

  useEffect(() => {
    if (!working) return;
    const heartbeat = setInterval(() => heartbeatRef.current(), HEARTBEAT_MS);
    return () => clearInterval(heartbeat);
  }, [working]);

  useEffect(() => {
    if (!working) return;
    // 60分操作がなければ確認を出し、さらに5分反応がなければ休憩にする
    const watcher = createIdleWatcher({
      idleMs: IDLE_LIMIT_MS,
      graceMs: IDLE_GRACE_MS,
      onConfirm: () => setConfirming(true),
      onActive: () => setConfirming(false),
      onIdle: () => stop(true),
    });
    // 確認の中のボタンを押したときは、ボタンの働き（続ける／休む）に任せる
    const activity = (event: Event) => {
      if ((event.target as Element | null)?.closest?.("[data-idle-notice]")) return;
      watcher.activity();
    };
    activityRef.current = () => watcher.activity();
    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, activity, { passive: true }));
    return () => {
      watcher.dispose();
      activityRef.current = () => {};
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, activity));
    };
  }, [working, stop]);

  // 「続ける」を押したとき。画面に触れたときと同じく数え直す
  const stillWorking = useCallback(() => activityRef.current(), []);

  return { workingIds, working, idledOut, confirming, status, start, stop: () => stop(false), stillWorking };
}
