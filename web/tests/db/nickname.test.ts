import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ALICE, BOB, createDb, OUTSIDER, runAs } from "./harness";

let db: PGlite;

beforeEach(async () => {
  db = await createDb();
});

async function setNickname(name: string, user = ALICE) {
  const rows = await runAs<{ result: { nickname: string } }>(db, user, "select public.set_nickname($1) as result", [name]);
  return rows[0].result.nickname;
}

describe("ニックネーム", () => {
  it("登録でき、前後の空白と全角英数を整える", async () => {
    expect(await setNickname("  ひろ   ABC ")).toBe("ひろ ABC");
  });

  it("空、13文字は拒否する。12文字は通る", async () => {
    await expect(setNickname("   ")).rejects.toThrow("invalid_nickname");
    await expect(setNickname("あ".repeat(13))).rejects.toThrow("invalid_nickname");
    expect(await setNickname("あ".repeat(12))).toHaveLength(12);
  });

  it("制御文字を拒否する", async () => {
    await expect(setNickname("a\u0007b")).rejects.toThrow("invalid_nickname");
  });

  it("禁止語を、大文字、全角、空白を混ぜても拒否する", async () => {
    for (const name of ["運営", "運営チーム", "ADMIN", "ａｄｍｉｎ", "ad min", "SHUKU SHUKU"]) {
      await expect(setNickname(name), name).rejects.toThrow("banned_nickname");
    }
  });

  it("他の人と同じ名前は拒否する。大文字小文字、全角半角の違いも同じとみなす", async () => {
    await setNickname("Hiro");
    for (const name of ["Hiro", "hiro", "HIRO", "Ｈｉｒｏ", " hiro "]) {
      await expect(setNickname(name, BOB), name).rejects.toThrow("nickname_taken");
    }
  });

  it("自分の今の名前で登録し直しても拒否されない", async () => {
    await setNickname("Hiro");
    expect(await setNickname("hiro")).toBe("hiro");
  });

  it("名前を変えると、前の名前は他の人が使える", async () => {
    await setNickname("ひろ");
    await setNickname("みなと");
    expect(await setNickname("ひろ", BOB)).toBe("ひろ");
  });

  it("名前の重複で拒否されても、元の名前は変わらない", async () => {
    await setNickname("ひろ");
    await setNickname("みなと", BOB);
    await expect(setNickname("ひろ", BOB)).rejects.toThrow("nickname_taken");
    const { rows } = await db.query<{ nickname: string }>("select nickname from public.profiles where user_id = $1", [BOB]);
    expect(rows).toEqual([{ nickname: "みなと" }]);
  });

  it("登録し直すと仮非表示が解除される", async () => {
    await setNickname("ひろ");
    await db.query("update public.profiles set nickname_hidden_at = now() where user_id = $1", [ALICE]);
    await setNickname("みなと");
    const { rows } = await db.query<{ nickname_hidden_at: string | null }>(
      "select nickname_hidden_at from public.profiles where user_id = $1",
      [ALICE],
    );
    expect(rows[0].nickname_hidden_at).toBeNull();
  });

  it("メンバーでない人は登録できない", async () => {
    await expect(setNickname("ひろ", OUTSIDER)).rejects.toThrow("not_a_member");
  });

  it("未ログインは実行できない", async () => {
    await expect(runAs(db, null, "select public.set_nickname('x')")).rejects.toThrow("permission denied");
  });

  it("本人は自分のニックネームを読め、他の人の行は読めない", async () => {
    await setNickname("ひろ");
    expect(await runAs(db, ALICE, "select nickname from public.profiles")).toEqual([{ nickname: "ひろ" }]);
    expect(await runAs(db, BOB, "select nickname from public.profiles")).toEqual([]);
  });

  it("利用者は禁止語の一覧を読めない", async () => {
    await expect(runAs(db, ALICE, "select * from private.banned_nickname_words")).rejects.toThrow("permission denied");
  });
});
