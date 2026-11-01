"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { PENDING_INVITE_COOKIE } from "@/lib/invite";
import { errorMessage } from "@/lib/labels";
import { createClient } from "@/lib/supabase/client";
import styles from "@/app/welcome/page.module.css";

const PENDING_INVITE_MAX_AGE_SECONDS = 600;

type State = "checking" | "needs-login" | "failed";

export function InviteClient() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [state, setState] = useState<State>("checking");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    void (async () => {
      const { data } = await supabase.auth.getClaims();
      if (!active) return;
      if (!data?.claims) {
        setState("needs-login");
        return;
      }
      const { error: redeemError } = await supabase.rpc("redeem_invite", { p_token: token });
      if (!active) return;
      if (redeemError) {
        setError(errorMessage(new Error(redeemError.message)));
        setState("failed");
        return;
      }
      router.replace("/");
    })();
    return () => {
      active = false;
    };
  }, [router, token]);

  async function signIn() {
    // Google から戻ったときに招待へ戻れるよう、少しの間だけ覚えておく
    document.cookie = `${PENDING_INVITE_COOKIE}=${encodeURIComponent(token)}; path=/; max-age=${PENDING_INVITE_MAX_AGE_SECONDS}; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
    const { error: signInError } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (signInError) {
      setError("ログインできませんでした。もう一度お試しください。");
      setState("failed");
    }
  }

  if (state === "checking") return <p className={styles.note}>招待を確認しています</p>;

  if (state === "needs-login") {
    return (
      <button type="button" className={styles.button} onClick={() => void signIn()}>
        Googleでログインして参加する
      </button>
    );
  }

  return (
    <p role="alert" className={styles.error}>
      {error}
    </p>
  );
}
