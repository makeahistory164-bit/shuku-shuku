"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { errorMessage } from "@/lib/labels";
import { createClient } from "@/lib/supabase/client";
import styles from "@/app/welcome/page.module.css";

export function CancelLeaveButton() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    const { error: cancelError } = await createClient().rpc("cancel_leave");
    if (cancelError) {
      setError(errorMessage(new Error(cancelError.message)));
      return;
    }
    router.replace("/");
  }

  return (
    <>
      <button type="button" className={styles.button} onClick={() => void cancel()}>
        焚き火へ戻る
      </button>
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </>
  );
}
