"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CampCanvas } from "@/components/CampCanvas";
import { TaskForm } from "@/components/TaskForm";
import {
  errorMessage,
  FIRE_STATE_LABEL,
  MAX_PENDING_TASKS,
  MAX_TASKS_PER_DAY,
  PENDING_NUDGE_COUNT,
} from "@/lib/labels";
import type { CompletionAnimation } from "@/lib/scene/timeline";
import { createTaskApi, type CampState, type Task, type TaskApi, type Today } from "@/lib/tasks";
import styles from "./TodayPanel.module.css";

const UNDO_DELETE_MS = 5000;
// 他の人の完了を反映するための定期的な読み直し。C5 で通知を足す
const CAMP_REFRESH_MS = 60000;

export function TodayPanel({ api: injectedApi }: { api?: TaskApi }) {
  const api = useMemo(() => injectedApi ?? createTaskApi(), [injectedApi]);
  const [today, setToday] = useState<Today | null>(null);
  const [camp, setCamp] = useState<CampState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<Task | null>(null);
  const [animation, setAnimation] = useState<CompletionAnimation | null>(null);
  const [addAnyway, setAddAnyway] = useState(false);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [loadedToday, loadedCamp] = await Promise.all([api.getToday(), api.getCampState()]);
      setToday(loadedToday);
      setCamp(loadedCamp);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [api]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await api.syncTimezone();
        const [loadedToday, loadedCamp] = await Promise.all([api.getToday(), api.getCampState()]);
        if (active) {
          setToday(loadedToday);
          setCamp(loadedCamp);
        }
      } catch (cause) {
        if (active) setError(errorMessage(cause));
      }
    })();

    // 別の端末での変更を、画面に戻ったときに反映する
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    const interval = setInterval(() => void refresh(), CAMP_REFRESH_MS);
    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
      clearInterval(interval);
    };
  }, [api, refresh]);

  useEffect(
    () => () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    },
    [],
  );

  async function run(action: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      return false;
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  function clearUndo() {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = null;
    setDeleted(null);
  }

  async function handleComplete(id: string) {
    await run(async () => {
      const result = await api.completeTask(id);
      if (!result) return;
      setAnimation({
        key: `${result.task_id}:${Date.now()}`,
        previousFireState: result.previous_fire_state,
        nextFireState: result.next_fire_state,
        relit: result.relit,
      });
    });
  }

  async function handleCreate(title: string) {
    const saved = await run(() => api.createTask(title));
    if (saved) setAddAnyway(false);
    return saved;
  }

  async function handleDelete(task: Task) {
    const removed = await run(() => api.deleteTask(task.id));
    if (!removed) return;
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setDeleted(task);
    undoTimer.current = setTimeout(clearUndo, UNDO_DELETE_MS);
  }

  async function handleRestore() {
    if (!deleted) return;
    const task = deleted;
    clearUndo();
    await run(() => api.restoreTask(task));
  }

  async function handleUpdate(id: string, title: string) {
    const saved = await run(() => api.updateTask(id, title));
    if (saved) setEditingId(null);
    return saved;
  }

  if (!today || !camp) {
    return (
      <section className={styles.panel}>
        {error ? (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        ) : (
          <p className={styles.muted}>焚き火を整えています</p>
        )}
      </section>
    );
  }

  const pendingCount = today.tasks.filter((task) => task.status === "pending").length;
  const reachedDailyLimit = today.tasks.length >= MAX_TASKS_PER_DAY;
  const reachedPendingLimit = pendingCount >= MAX_PENDING_TASKS;
  const canAdd = !reachedDailyLimit && !reachedPendingLimit;
  const showNudge = canAdd && pendingCount >= PENDING_NUDGE_COUNT;

  return (
    <div className={styles.layout}>
      <CampCanvas
        fireState={camp.fire_state}
        animation={animation}
        onAnimationEnd={() => setAnimation(null)}
      />
      <section className={styles.panel}>
      <dl className={styles.summary}>
        <div>
          <dt>みんなの火</dt>
          <dd>{FIRE_STATE_LABEL[camp.fire_state]}</dd>
        </div>
        <div>
          <dt>今日のみんなの薪</dt>
          <dd>{camp.wood_count}本</dd>
        </div>
        <div>
          <dt>あなたの完了</dt>
          <dd>{today.completed_count}本</dd>
        </div>
      </dl>

      {today.tasks.length === 0 ? <p className={styles.muted}>まだ薪は置かれていません。</p> : null}

      <ul className={styles.list}>
        {today.tasks.map((task) => (
          <li key={task.id} className={task.status === "done" ? styles.taskDone : styles.task}>
            {editingId === task.id ? (
              <TaskForm
                initialTitle={task.title}
                submitLabel="保存"
                disabled={busy}
                onSubmit={(title) => handleUpdate(task.id, title)}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <>
                <input
                  type="checkbox"
                  className={styles.check}
                  checked={task.status === "done"}
                  disabled={busy}
                  aria-label={task.status === "done" ? "完了を戻す" : "薪を火へ運ぶ"}
                  onChange={() =>
                    void (task.status === "done"
                      ? run(() => api.undoCompletion(task.id))
                      : handleComplete(task.id))
                  }
                />
                <div className={styles.taskText}>
                  <span className={styles.taskTitle}>{task.title}</span>
                  <span className={styles.muted}>{task.status === "done" ? "燃えた薪" : "薪"}</span>
                </div>
                <div className={styles.taskActions}>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy}
                    onClick={() => setEditingId(task.id)}
                  >
                    編集
                  </button>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy}
                    onClick={() => void handleDelete(task)}
                  >
                    削除
                  </button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>

      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}

      {deleted ? (
        <div className={styles.undo} role="status">
          <span>薪を片づけました。</span>
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => void handleRestore()}>
            元に戻す
          </button>
        </div>
      ) : null}

      {reachedDailyLimit ? (
        <p className={styles.nudge}>今日の薪は{MAX_TASKS_PER_DAY}本まで。</p>
      ) : reachedPendingLimit ? (
        <p className={styles.nudge}>
          いまの薪は{pendingCount}本です。1本終えると、次の薪を置けます。
        </p>
      ) : showNudge ? (
        <p className={styles.nudge}>
          いまの薪は{pendingCount}本です。まずはこの{pendingCount}本を火にくべましょう。
        </p>
      ) : null}

      {showNudge && !addAnyway ? (
        <button type="button" className={styles.secondary} onClick={() => setAddAnyway(true)}>
          それでも追加する
        </button>
      ) : canAdd ? (
        <TaskForm submitLabel="薪を置く" disabled={busy} onSubmit={handleCreate} />
      ) : null}
      </section>
    </div>
  );
}
