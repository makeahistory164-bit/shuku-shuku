"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { errorMessage, NICKNAME_MAX_LENGTH } from "@/lib/labels";
import { createClient } from "@/lib/supabase/client";
import styles from "./page.module.css";

interface WelcomeFormProps {
  initialName?: string;
  submitLabel?: string;
}

export function WelcomeForm({ initialName = "", submitLabel = "焚き火へ向かう" }: WelcomeFormProps) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const { error: saveError } = await createClient().rpc("set_nickname", { p_name: name });
    if (saveError) {
      setError(errorMessage(new Error(saveError.message)));
      setPending(false);
      return;
    }
    router.replace("/");
  }

  return (
    <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
      <label htmlFor="nickname">ニックネーム</label>
      <input
        id="nickname"
        className={styles.input}
        value={name}
        maxLength={NICKNAME_MAX_LENGTH}
        placeholder="1〜12文字"
        autoComplete="off"
        onChange={(event) => setName(event.target.value)}
      />
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
      <button type="submit" className={styles.button} disabled={pending}>
        {submitLabel}
      </button>
    </form>
  );
}
