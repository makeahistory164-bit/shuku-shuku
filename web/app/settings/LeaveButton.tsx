"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { errorMessage } from "@/lib/labels";
import { createClient } from "@/lib/supabase/client";
import styles from "@/app/welcome/page.module.css";

export function LeaveButton() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    const { error: leaveError } = await createClient().rpc("leave_camp");
    if (leaveError) {
      setError(errorMessage(new Error(leaveError.message)));
      return;
    }
    router.replace("/leaving");
  }

  return (
    <>
      {confirming ? (
        <div className={styles.actions}>
          <button type="button" className={styles.secondaryButton} onClick={() => setConfirming(false)}>
            やめる
          </button>
          <button type="button" className={styles.dangerButton} onClick={() => void leave()}>
            退会する
          </button>
        </div>
      ) : (
        <button type="button" className={styles.secondaryButton} onClick={() => setConfirming(true)}>
          退会の手続きへ
        </button>
      )}
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </>
  );
}
