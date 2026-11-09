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

  const { data: membership } = await supabase
    .from("camp_members")
    .select("left_at")
    .eq("user_id", data.claims.sub)
    .maybeSingle();
  if (!membership) redirect("/not-invited");
  if (membership.left_at) redirect("/leaving");

  const { data: profile } = await supabase
    .from("profiles")
    .select("nickname, buddy_kind, volume_ambient, volume_sfx")
    .eq("user_id", data.claims.sub)
    .maybeSingle();
  if (!profile?.nickname) redirect("/welcome");

  return (
    <TodayPanel
      selfId={data.claims.sub}
      volumeAmbient={profile.volume_ambient}
      volumeSfx={profile.volume_sfx}
      nickname={profile.nickname}
      buddy={profile.buddy_kind}
    />
  );
}

export default function Home() {
  return (
    <main className={styles.page}>
      <Suspense>
        <Camp />
      </Suspense>
    </main>
  );
}
