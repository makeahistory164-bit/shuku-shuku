import { CancelLeaveButton } from "./CancelLeaveButton";
import styles from "@/app/welcome/page.module.css";

export default function LeavingPage() {
  return (
    <main>
      <div className={styles.panel}>
        <h1>退会の手続き中です</h1>
        <p>退会の申請から7日を過ぎると、個人のデータを完全に削除します。それまでは戻れます。</p>
        <CancelLeaveButton />
        <form action="/auth/signout" method="post">
          <button type="submit" className={styles.secondaryButton}>
            ログアウト
          </button>
        </form>
      </div>
    </main>
  );
}
