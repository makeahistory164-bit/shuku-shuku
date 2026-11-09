"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { errorMessage } from "@/lib/labels";
import { createClient } from "@/lib/supabase/client";
import formStyles from "@/app/welcome/page.module.css";
import styles from "./page.module.css";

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
      <button type="button" className={styles.row} aria-expanded={confirming} aria-controls="leave-confirm"
        onClick={() => setConfirming((open) => !open)}>
        退会する<span aria-hidden="true" className={styles.chevron}>›</span>
      </button>
      {confirming ? (
        <div id="leave-confirm" className={styles.confirm}>
          <p className={styles.note}>
            退会するとキャンプからすぐに消えます。7日が経過するまでは、ログインして取り消しの操作をすれば戻れます。7日が経過すると、薪の名前や記録を含む個人のデータをデータベースから削除します。バックアップには、その後もしばらく残ります。キャンプの日別の合計は、集計値なので残ります。
          </p>
          <div className={formStyles.actions}>
            <button type="button" className={formStyles.secondaryButton} onClick={() => setConfirming(false)}>
              やめる
            </button>
            <button type="button" className={formStyles.dangerButton} onClick={() => void leave()}>
              退会する
            </button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </>
  );
}
