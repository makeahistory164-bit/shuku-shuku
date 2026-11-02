"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { LegalLinks } from "@/components/LegalLinks";
import { PENDING_INVITE_COOKIE } from "@/lib/invite";
import { errorMessage } from "@/lib/labels";
import { TERMS_VERSION } from "@/lib/legal";
import { createClient } from "@/lib/supabase/client";
import styles from "@/app/welcome/page.module.css";

const PENDING_INVITE_MAX_AGE_SECONDS = 600;

type State = "checking" | "needs-login" | "needs-consent" | "joining" | "failed";

// この Cookie は同意のボタンを押したときにしか作らないので、同意の証拠にもなる。
// URL の引数だと、他人が作ったリンクで同意なしに参加させられてしまう
function takeAgreedInvite(token: string) {
  const agreed = document.cookie
    .split("; ")
    .some((cookie) => cookie === `${PENDING_INVITE_COOKIE}=${encodeURIComponent(token)}`);
  document.cookie = `${PENDING_INVITE_COOKIE}=; path=/; max-age=0`;
  return agreed;
}

export function InviteClient() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [state, setState] = useState<State>("checking");
  const [error, setError] = useState<string | null>(null);

  const join = useCallback(async () => {
    setState("joining");
    const { error: redeemError } = await createClient().rpc("redeem_invite", {
      p_token: token,
      p_terms_version: TERMS_VERSION,
    });
    if (redeemError) {
      setError(errorMessage(new Error(redeemError.message)));
      setState("failed");
      return;
    }
    router.replace("/");
  }, [router, token]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data } = await createClient().auth.getClaims();
      if (!active) return;
      if (!data?.claims) {
        setState("needs-login");
      } else if (takeAgreedInvite(token)) {
        await join();
      } else {
        setState("needs-consent");
      }
    })();
    return () => {
      active = false;
    };
  }, [join, token]);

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

  if (state === "checking" || state === "joining") return <p className={styles.note}>招待を確認しています</p>;

  if (state === "needs-login") {
    return (
      <>
        <LegalLinks className={styles.note} />
        <button type="button" className={styles.button} onClick={() => void signIn()}>
          規約に同意してGoogleでログイン
        </button>
      </>
    );
  }

  if (state === "needs-consent") {
    return (
      <>
        <LegalLinks className={styles.note} />
        <button type="button" className={styles.button} onClick={() => void join()}>
          規約に同意して参加する
        </button>
      </>
    );
  }

  return (
    <p role="alert" className={styles.error}>
      {error}
    </p>
  );
}
