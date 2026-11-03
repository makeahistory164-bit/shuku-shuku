import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ALICE, BOB, OWNER, OUTSIDER, createDb, runAs } from "./harness";
let db: PGlite;
beforeEach(async () => { db = await createDb(); });
afterEach(async () => { await db.close(); });
const setKind = (kind: unknown, user: string | null = ALICE) => runAs(db, user, "select public.set_buddy_kind($1)", [kind]);
const profile = async (user: string) => (await db.query("select buddy_kind from public.profiles where user_id = $1", [user])).rows;
it("既存・新規のプロフィールはきつねになる", async () => {
  await runAs(db, ALICE, "select public.set_nickname('ひろ')");
  expect(await profile(ALICE)).toEqual([{ buddy_kind: "fox" }]);
  await db.query("insert into public.profiles(user_id) values ($1) on conflict do nothing", [OWNER]);
  expect(await profile(OWNER)).toEqual([{ buddy_kind: "fox" }]);
});
it("全種類に変更でき、本人の行だけを変える", async () => {
  await setKind("owl", BOB);
  for (const kind of ["fox", "bear", "owl"]) {
    await setKind(kind);
    expect(await profile(ALICE)).toEqual([{ buddy_kind: kind }]);
    expect(await profile(BOB)).toEqual([{ buddy_kind: "owl" }]);
  }
  await expect(runAs(db, ALICE, "update public.profiles set buddy_kind = 'bear' where user_id = $1", [BOB])).rejects.toThrow("permission denied");
});
it("不正な値・未ログイン・キャンプ外を拒否する", async () => {
  for (const value of [null, "", "human", "FOX"]) await expect(setKind(value)).rejects.toThrow("invalid_buddy_kind");
  await expect(setKind("bear", null)).rejects.toThrow("permission denied");
  await expect(setKind("bear", OUTSIDER)).rejects.toThrow("not_a_member");
  await setKind("bear");
  await expect(db.query("update public.profiles set buddy_kind = 'human' where user_id = $1", [ALICE])).rejects.toThrow("check constraint");
  await expect(db.query("update public.profiles set buddy_kind = null where user_id = $1", [ALICE])).rejects.toThrow("not-null constraint");
});
it("仲間に種類を返す。退会で一覧から消え、期限後に削除される", async () => {
  await setKind("owl");
  const members = async () => (await runAs<{ result: { members: {user_id: string; buddy_kind: string}[] } }>(db, BOB, "select public.get_camp_state() as result"))[0].result.members;
  expect((await members()).find((member) => member.user_id === ALICE)).toEqual({ user_id: ALICE, nickname: null, buddy_kind: "owl" });
  await runAs(db, ALICE, "select public.leave_camp()");
  expect((await members()).some((member) => member.user_id === ALICE)).toBe(false);
  await expect(setKind("bear")).rejects.toThrow("not_a_member");
  await db.query("update public.camp_members set left_at = now() - interval '8 days' where user_id = $1", [ALICE]);
  await db.query("select private.purge_expired_data()");
  expect(await profile(ALICE)).toEqual([]);
});

it("種類の列がない既存のプロフィールにも、追加時にきつねが入る", async () => {
  await runAs(db, OWNER, "select public.set_nickname('森の人')");
  await db.exec("alter table public.profiles drop column buddy_kind; drop function public.set_buddy_kind(text)");
  await db.exec(readFileSync(new URL("../../../supabase/migrations/20261103080000_buddy_kind.sql", import.meta.url), "utf8"));
  expect(await profile(OWNER)).toEqual([{ buddy_kind: "fox" }]);
  expect((await db.query("select nickname from public.profiles where user_id = $1", [OWNER])).rows).toEqual([{ nickname: "森の人" }]);
});
