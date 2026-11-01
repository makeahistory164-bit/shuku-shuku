import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { WelcomeForm } from "@/app/welcome/WelcomeForm";
import styles from "@/app/welcome/page.module.css";
import { LeaveButton } from "./LeaveButton";

async function Settings() {
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  const { data: profile } = await supabase
    .from("profiles")
    .select("nickname")
    .eq("user_id", data.claims.sub)
    .maybeSingle();

  return (
    <>
      <section className={styles.form}>
        <h2>名前を変える</h2>
        <WelcomeForm initialName={profile?.nickname ?? ""} submitLabel="変更する" />
      </section>
      <section className={styles.form}>
        <h2>ログアウト</h2>
        <form action="/auth/signout" method="post">
          <button type="submit" className={styles.secondaryButton}>
            ログアウト
          </button>
        </form>
      </section>
      <section className={styles.form}>
        <h2>退会</h2>
        <p className={styles.note}>
          退会するとキャンプからすぐに消えます。7日以内ならログインして戻れます。7日を過ぎると、薪の名前や記録を含む個人のデータを完全に削除します。キャンプの日別の合計は、個人を含まないので残ります。
        </p>
        <LeaveButton />
      </section>
    </>
  );
}

export default function SettingsPage() {
  return (
    <main>
      <div className={styles.panel}>
        <h1>設定</h1>
        <Suspense>
          <Settings />
        </Suspense>
        <Link href="/">焚き火へ戻る</Link>
      </div>
    </main>
  );
}
