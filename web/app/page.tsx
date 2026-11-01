import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { TodayPanel } from "@/components/TodayPanel";
import { createClient } from "@/lib/supabase/server";
import styles from "./page.module.css";

async function Camp() {
  // Supabase はトークン検証で現在時刻を読むため、必ずリクエスト時に実行する
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error) console.error("getClaims failed:", error.name, error.message);
  if (!data?.claims) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("nickname")
    .eq("user_id", data.claims.sub)
    .maybeSingle();
  if (!profile?.nickname) redirect("/welcome");

  return (
    <>
      <div className={styles.account}>
        <span>{profile.nickname}</span>
        <form action="/auth/signout" method="post">
          <button type="submit" className={styles.signOut}>
            ログアウト
          </button>
        </form>
      </div>
      <TodayPanel selfId={data.claims.sub} />
    </>
  );
}

export default function Home() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>SHUKU SHUKU</h1>
      </header>
      <Suspense>
        <Camp />
      </Suspense>
    </main>
  );
}
