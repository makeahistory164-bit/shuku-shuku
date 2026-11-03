import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { LegalLinks } from "@/components/LegalLinks";
import { createClient } from "@/lib/supabase/server";
import { WelcomeForm } from "@/app/welcome/WelcomeForm";
import styles from "@/app/welcome/page.module.css";
import { VolumeForm } from "./VolumeForm";
import { LeaveButton } from "./LeaveButton";

async function Settings() {
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  const { data: profile } = await supabase
    .from("profiles")
    .select("nickname, buddy_kind, volume_ambient, volume_sfx")
    .eq("user_id", data.claims.sub)
    .maybeSingle();

  return (
    <>
      <section className={styles.form}>
        <h2>名前と相棒を変える</h2>
        <WelcomeForm initialName={profile?.nickname ?? ""} initialKind={profile?.buddy_kind} submitLabel="変更する" />
      </section>
      <VolumeForm ambient={profile?.volume_ambient ?? 0.6} sfx={profile?.volume_sfx ?? 0.8} />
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
          退会するとキャンプからすぐに消えます。7日が経過するまでは、ログインして取り消しの操作をすれば戻れます。7日が経過すると、薪の名前や記録を含む個人のデータをデータベースから削除します。バックアップには、その後もしばらく残ります。キャンプの日別の合計は、集計値なので残ります。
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
        <section className={styles.form}>
          <h2>規約</h2>
          <LegalLinks className={styles.note} />
        </section>
        <Link href="/">焚き火へ戻る</Link>
      </div>
    </main>
  );
}
