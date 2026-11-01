"use client";

import { useState, type FormEvent } from "react";
import { TASK_TITLE_MAX_LENGTH } from "@/lib/labels";
import styles from "./TodayPanel.module.css";

interface TaskFormProps {
  initialTitle?: string;
  submitLabel: string;
  disabled: boolean;
  onSubmit: (title: string) => Promise<boolean>;
  onCancel?: () => void;
}

export function TaskForm({
  initialTitle = "",
  submitLabel,
  disabled,
  onSubmit,
  onCancel,
}: TaskFormProps) {
  const [title, setTitle] = useState(initialTitle);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const saved = await onSubmit(title);
    if (saved && !onCancel) setTitle("");
  }

  return (
    <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
      <input
        className={styles.input}
        value={title}
        maxLength={TASK_TITLE_MAX_LENGTH}
        placeholder="今日の薪の名前"
        aria-label="薪の名前"
        onChange={(event) => setTitle(event.target.value)}
      />
      <div className={styles.formActions}>
        {onCancel ? (
          <button type="button" className={styles.secondary} onClick={onCancel}>
            閉じる
          </button>
        ) : null}
        <button type="submit" className={styles.primary} disabled={disabled}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
