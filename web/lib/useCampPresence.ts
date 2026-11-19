"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

const IDLE_LIMIT_MS = 30 * 60 * 1000;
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
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => stop(true), IDLE_LIMIT_MS);
    };
    reset();
    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, reset, { passive: true }));
    return () => {
      clearTimeout(timer);
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, reset));
    };
  }, [working, stop]);

  return { workingIds, working, idledOut, status, start, stop: () => stop(false) };
}
