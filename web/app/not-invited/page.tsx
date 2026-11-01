import styles from "@/app/welcome/page.module.css";

export default function NotInvitedPage() {
  return (
    <main>
      <div className={styles.panel}>
        <h1>招待が必要です</h1>
        <p>このキャンプには、招待リンクから参加できます。招待してくれた人に、リンクを確認してください。</p>
        <form action="/auth/signout" method="post">
          <button type="submit" className={styles.secondaryButton}>
            ログアウト
          </button>
        </form>
      </div>
    </main>
  );
}
