import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { WelcomeForm } from "@/app/welcome/WelcomeForm";
import { BUDDY_NAMES, buddyKind } from "@/lib/buddy";
import { VolumeForm } from "./VolumeForm";
import { LeaveButton } from "./LeaveButton";
import styles from "./page.module.css";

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
      <h2 className={styles.caption}>あなたと相棒</h2>
      <section className={styles.card}>
        <div className={styles.me}>
          <p className={styles.myName}>{profile?.nickname ?? "名前はまだありません"}</p>
          <p className={styles.note}>相棒：{BUDDY_NAMES[buddyKind(profile?.buddy_kind)]}</p>
        </div>
        <WelcomeForm initialName={profile?.nickname ?? ""} initialKind={profile?.buddy_kind} submitLabel="変更する" />
      </section>
      <h2 className={styles.caption}>音</h2>
      <VolumeForm ambient={profile?.volume_ambient ?? 0.6} sfx={profile?.volume_sfx ?? 0.8} />
      <h2 className={styles.caption}>アカウント</h2>
      <section className={`${styles.card} ${styles.list}`}>
        <form action="/auth/signout" method="post">
          <button type="submit" className={styles.row}>
            ログアウト<span aria-hidden="true">›</span>
          </button>
        </form>
        <Link href="/terms" target="_blank" className={styles.row}>
          利用規約<span aria-hidden="true">↗</span>
        </Link>
        <Link href="/privacy" target="_blank" className={styles.row}>
          プライバシーポリシー<span aria-hidden="true">↗</span>
        </Link>
      </section>
      <section className={`${styles.card} ${styles.danger}`} aria-label="退会">
        <LeaveButton />
      </section>
    </>
  );
}

export default function SettingsPage() {
  return (
    <main>
      <div className={styles.page}>
        <Link href="/" className={styles.back}>
          <span aria-hidden="true">←</span>焚き火へ戻る
        </Link>
        <h1>設定</h1>
        <Suspense>
          <Settings />
        </Suspense>
      </div>
    </main>
  );
}
