"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { errorMessage, NICKNAME_MAX_LENGTH } from "@/lib/labels";
import { createClient } from "@/lib/supabase/client";
import styles from "./page.module.css";

export function WelcomeForm() {
  const router = useRouter();
  const [name, setName] = useState("");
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
        焚き火へ向かう
      </button>
    </form>
  );
}
