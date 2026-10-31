import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

async function Account() {
  // Supabase はトークン検証で現在時刻を読むため、必ずリクエスト時に実行する
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error) console.error("getClaims failed:", error.name, error.message);
  if (!data?.claims) redirect("/login");

  return (
    <>
      <p>{data.claims.email}</p>
      <form action="/auth/signout" method="post">
        <button type="submit">ログアウト</button>
      </form>
    </>
  );
}

export default function Home() {
  return (
    <main>
      <div>
        <h1>SHUKU SHUKU</h1>
        <Suspense>
          <Account />
        </Suspense>
      </div>
    </main>
  );
}
