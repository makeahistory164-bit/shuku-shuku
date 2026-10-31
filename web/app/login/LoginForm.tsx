"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import styles from "./page.module.css";

export function LoginForm() {
  const callbackFailed = useSearchParams().has("error");
  const [error, setError] = useState(callbackFailed);
  const [pending, setPending] = useState(false);

  async function signInWithGoogle() {
    setPending(true);
    setError(false);
    const { error: signInError } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (signInError) {
      setError(true);
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={styles.button}
        disabled={pending}
        onClick={() => void signInWithGoogle()}
      >
        Googleでログイン
      </button>
      {error ? (
        <p role="alert" className={styles.error}>
          ログインできませんでした。もう一度お試しください。
        </p>
      ) : null}
    </>
  );
}
