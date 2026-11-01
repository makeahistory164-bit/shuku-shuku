"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

const IDLE_LIMIT_MS = 30 * 60 * 1000;
const UPDATE_EVENT = "camp-updated";
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "pointermove"] as const;

interface PresenceOptions {
  campId: string | null;
  selfId: string | null;
  onCampUpdated: () => void;
}

export type PresenceStatus = "connecting" | "connected" | "unauthorized" | "disconnected";

export function useCampPresence({ campId, selfId, onCampUpdated }: PresenceOptions) {
  const [workingIds, setWorkingIds] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  const [idledOut, setIdledOut] = useState(false);
  const [status, setStatus] = useState<PresenceStatus>("connecting");
  const channelRef = useRef<RealtimeChannel | null>(null);
  const workingRef = useRef(false);
  const updatedRef = useRef(onCampUpdated);

  useEffect(() => {
    updatedRef.current = onCampUpdated;
  });

  useEffect(() => {
    if (!campId || !selfId) return;
    const supabase = createClient();
    const channel = supabase.channel(`camp:${campId}`, {
      config: { private: true, presence: { key: selfId } },
    });
    channelRef.current = channel;

    channel
      // join と leave は同じ人でも複数回届くので、全体の状態だけで表示を決める
      .on("presence", { event: "sync" }, () => setWorkingIds(Object.keys(channel.presenceState())))
      // 開いた後に増えたメンバーは一覧にまだいないので、誰かが来たら読み直す
      .on("presence", { event: "join" }, () => updatedRef.current())
      .on("broadcast", { event: UPDATE_EVENT }, () => updatedRef.current())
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
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [campId, selfId]);

  const stop = useCallback((byIdle: boolean) => {
    workingRef.current = false;
    setWorking(false);
    setIdledOut(byIdle);
    void channelRef.current?.untrack();
  }, []);

  const start = useCallback(() => {
    workingRef.current = true;
    setWorking(true);
    setIdledOut(false);
    void channelRef.current?.track({ working: true });
  }, []);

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

  const notifyUpdated = useCallback(() => {
    void channelRef.current?.send({ type: "broadcast", event: UPDATE_EVENT, payload: {} });
  }, []);

  return { workingIds, working, idledOut, status, start, stop: () => stop(false), notifyUpdated };
}
