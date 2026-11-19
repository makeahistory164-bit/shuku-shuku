"use client";

import Link from "next/link";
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
import { useCampAudio } from "@/lib/useCampAudio";
import { BUDDY_NAMES, buddyKind } from "@/lib/buddy";
import type { CompletionAnimation } from "@/lib/scene/timeline";
import { assignSeats } from "@/lib/scene/seating";
import { useCampPresence } from "@/lib/useCampPresence";
import { createTaskApi, type CampState, type Task, type TaskApi, type Today } from "@/lib/tasks";
import styles from "./TodayPanel.module.css";

const UNDO_DELETE_MS = 5000;
// 通知の取りこぼしに備えた定期的な読み直し
const CAMP_REFRESH_MS = 60000;

// 板の上の小さな絵。文字と同じ色で描く
function SoundIcon({ on }: { on: boolean }) {
  return <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" />{on ? <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" /> : <path d="M16 10l5 5M21 10l-5 5" />}</svg>;
}
function GearIcon() {
  return <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /><circle cx="12" cy="12" r="6.5" /></svg>;
}

export function TodayPanel({ api: injectedApi, selfId, nickname, buddy, volumeAmbient = 0.6, volumeSfx = 0.8 }: { api?: TaskApi; selfId: string; nickname?: string; buddy?: string; volumeAmbient?: number; volumeSfx?: number }) {
  const api = useMemo(() => injectedApi ?? createTaskApi(), [injectedApi]);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [today, setToday] = useState<Today | null>(null);
  const [camp, setCamp] = useState<CampState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<Task | null>(null);
  const [animation, setAnimation] = useState<CompletionAnimation | null>(null);
  const [addAnyway, setAddAnyway] = useState(false);
  const [reportTarget, setReportTarget] = useState<string | null>(null);
  const [reported, setReported] = useState(false);
  const audio = useCampAudio(camp?.fire_state ?? "ember", volumeAmbient, volumeSfx);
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

  const refreshCamp = useCallback(async () => {
    try {
      setCamp(await api.getCampState());
    } catch {
      // 次の定期的な読み直しに任せる
    }
  }, [api]);

  const presence = useCampPresence({
    campId: camp?.camp_id ?? null,
    selfId,
    onCampUpdated: () => void refreshCamp(),
    onHeartbeat: () => void api.keepWorking().catch(() => {}),
    onStopped: () => void api.stopWork().catch(() => {}),
  });

  // Presence のキーは名乗れてしまうので、サーバーに作業中と記録されているメンバーだけを表示する。
  // 自分は手元の状態で判断する。Presence は、閉じた人をすぐ外すために使う
  const workingIds = useMemo(() => {
    const verified = new Set(camp?.working_ids ?? []);
    const memberIds = new Set(camp?.members.map((member) => member.user_id));
    return presence.workingIds.filter(
      (id) => memberIds.has(id) && (id === selfId ? presence.working : verified.has(id)),
    );
  }, [camp, presence.workingIds, presence.working, selfId]);

  const workingMembers = useMemo(() => camp?.members.filter((member) => workingIds.includes(member.user_id)) ?? [], [camp, workingIds]);

  const seating = useMemo(() => assignSeats(workingIds, selfId), [workingIds, selfId]);

  async function handleStartWork() {
    audio.play("start");
    presence.start();
    await run(() => api.startWork());
  }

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
    audio.play("check");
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

  async function handleUndo(id: string) {
    await run(() => api.undoCompletion(id));
  }

  function startReport(userId: string) {
    setReported(false);
    setReportTarget(userId);
  }

  async function confirmReport() {
    if (!reportTarget) return;
    const target = reportTarget;
    setReportTarget(null);
    const sent = await run(() => api.reportNickname(target));
    setReported(sent);
  }

  async function handleCreate(title: string) {
    const saved = await run(() => api.createTask(title));
    if (saved) { setAddAnyway(false); audio.play("stick"); }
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
    await run(() => api.restoreTask(task.id));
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

  const nextTask = today.tasks.find((task) => task.status === "pending");
  const pendingCount = today.tasks.filter((task) => task.status === "pending").length;
  const reachedDailyLimit = today.tasks.length >= MAX_TASKS_PER_DAY;
  const reachedPendingLimit = pendingCount >= MAX_PENDING_TASKS;
  const canAdd = !reachedDailyLimit && !reachedPendingLimit;
  const showNudge = canAdd && pendingCount >= PENDING_NUDGE_COUNT;

  return (
    <div className={styles.layout} style={{ background: `rgb(${audio.time.sky.join(",")})` }}>
      <header className={styles.campInfo}>
        <p className={styles.brand}>SHUKU SHUKU</p>
        <h1>{camp.name}</h1>
        <p>みんなの火 · {FIRE_STATE_LABEL[camp.fire_state]}</p>
        <p>今日のみんなの薪 <strong>{camp.wood_count}本</strong></p>
      </header>
      <div className={styles.sceneArea}>
        <CampCanvas
          timeOfDay={audio.time}
          onSound={audio.play}
          onFireGrow={audio.boost}
          fireState={camp.fire_state}
          animation={animation}
          onAnimationEnd={() => setAnimation(null)}
          seating={seating}
          selfId={selfId}
          members={camp.members}
        />
      </div>
      <aside className={styles.board} aria-label="あなたの薪と操作">
        <div className={styles.boardTop}>
          <div className={styles.me}>
            {nickname ? <p className={styles.myName}>{nickname}</p> : null}
            <p className={styles.muted}>相棒：{BUDDY_NAMES[buddyKind(buddy)]}</p>
          </div>
          <div className={styles.topActions}>
            <button type="button" className={`${styles.secondary} ${styles.iconButton}`} aria-pressed={audio.enabled} onClick={audio.toggle}>
              <SoundIcon on={audio.enabled} />音 {audio.enabled ? "オン" : "オフ"}
            </button>
            <Link href="/settings" className={`${styles.secondary} ${styles.iconButton}`}>
              <GearIcon />設定
            </Link>
          </div>
        </div>
        <div className={styles.work}>
          {presence.working ? (
            <button type="button" className={styles.secondary} onClick={presence.stop}>
              休む
            </button>
          ) : (
            <button type="button" className={styles.primary} onClick={() => void handleStartWork()}>
              作業を始める
            </button>
          )}
          {presence.status === "disconnected" || presence.status === "unauthorized" ? (
            <p role="status" className={styles.error}>
              みんなの焚き火につながっていません。通信を確認して、再読み込みしてください。
            </p>
          ) : null}
          {presence.idledOut ? <p className={styles.muted}>しばらく操作がなかったので、休憩中にしました。</p> : null}
        </div>
        <div className={styles.boardHeading}>
          <h2>今日のあなたの薪</h2>
          <p>あなたの完了 <strong>{today.completed_count}本</strong></p>
          <button type="button" className={`${styles.secondary} ${styles.boardToggle}`}
            aria-expanded={boardOpen} aria-controls="wood-board"
            onClick={() => setBoardOpen((open) => !open)}>
            {boardOpen ? "薪をたたむ" : "薪をすべて見る"}
          </button>
        </div>
        <div className={styles.nextTask} hidden={boardOpen}>
          {nextTask ? (
            <label className={styles.task}>
              <input type="checkbox" className={styles.check} checked={false} disabled={busy}
                onChange={() => void handleComplete(nextTask.id)} />
              <span className={styles.taskText}><span className={styles.muted}>次の1本</span>
                <span className={styles.taskTitle}>{nextTask.title}</span></span>
            </label>
          ) : <p className={styles.muted}>次の薪はありません。「薪をすべて見る」から薪を置けます。</p>}
        </div>
        <button type="button" className={styles.secondary} aria-expanded={peopleOpen}
          aria-controls="camp-people" onClick={() => setPeopleOpen((open) => !open)}>
          いま焚き火にいる人（{workingMembers.length}人）
        </button>
        <ul id="camp-people" className={styles.people} hidden={!peopleOpen}>
          {workingMembers.map((member) => (
            <li key={member.user_id} className={styles.person}>
              <span>{member.nickname ?? "名前を整えています"}{member.user_id === selfId ? "（あなた）" : ""}</span>
              {member.user_id !== selfId && member.nickname ? (
                <button type="button" className={styles.secondary} aria-label={`${member.nickname}を通報`}
                  onClick={() => startReport(member.user_id)}>通報</button>
              ) : null}
            </li>
          ))}
        </ul>
        {reportTarget ? (
          <div className={styles.undo} role="alertdialog" aria-label="名前の通報">
            <span>
              「{camp.members.find((member) => member.user_id === reportTarget)?.nickname}」を不適切な名前として通報しますか？
            </span>
            <span className={styles.taskActions}>
              <button type="button" className={styles.secondary} onClick={() => setReportTarget(null)}>
                やめる
              </button>
              <button type="button" className={styles.secondary} disabled={busy} onClick={() => void confirmReport()}>
                通報する
              </button>
            </span>
          </div>
        ) : null}
        {reported ? <p role="status" className={styles.muted}>通報を受け付けました。ありがとうございます。</p> : null}
        {camp.members.find((member) => member.user_id === selfId)?.nickname === null ? (
          <p role="status" className={styles.nudge}>
            あなたの名前は確認中のため、他の人には表示されていません。
            <Link href="/settings">名前を変更する</Link>
          </p>
        ) : null}
        {error ? <p role="alert" className={styles.error}>{error}</p> : null}
        {deleted ? (
          <div className={styles.undo} role="status">
            <span>薪を片づけました。</span>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => void handleRestore()}>元に戻す</button>
          </div>
        ) : null}
        <section id="wood-board" className={`${styles.panel} ${boardOpen ? "" : styles.closed}`}>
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
                  <label className={styles.checkTarget}>
                    <input
                      type="checkbox"
                      className={styles.check}
                      checked={task.status === "done"}
                      disabled={busy}
                      aria-label={`${task.title}：${task.status === "done" ? "完了を戻す" : "薪を火へ運ぶ"}`}
                      onChange={() =>
                        void (task.status === "done"
                          ? handleUndo(task.id)
                          : handleComplete(task.id))
                      }
                    />
                  </label>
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
      </aside>
    </div>
  );
}
