import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ALICE, BOB, createDb, OUTSIDER, runAs } from "./harness";

const OUTSIDER_2 = "00000000-0000-4000-8000-0000000000f2";

let db: PGlite;

beforeEach(async () => {
  db = await createDb();
  await db.query("insert into auth.users (id) values ($1)", [OUTSIDER_2]);
});

async function createInvite(maxUses = 1, days = 7) {
  const { rows } = await db.query<{ token: string }>("select private.create_invite($1, $2) as token", [maxUses, days]);
  return rows[0].token;
}
const redeem = (user: string | null, token: string) => runAs(db, user, "select public.redeem_invite($1)", [token]);
const isMember = async (user: string) =>
  (await db.query("select 1 from public.camp_members where user_id = $1 and left_at is null", [user])).rows.length === 1;
const usedCount = async () =>
  (await db.query<{ used_count: number }>("select used_count from public.invites")).rows[0].used_count;

describe("招待リンク", () => {
  it("有効な招待でメンバーになり、機能が使える", async () => {
    await redeem(OUTSIDER, await createInvite());
    expect(await isMember(OUTSIDER)).toBe(true);
    await expect(runAs(db, OUTSIDER, "select public.get_today()")).resolves.toHaveLength(1);
  });

  it("トークンは64文字の16進数で、平文では保存しない", async () => {
    const token = await createInvite();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const { rows } = await db.query<{ token_hash: string }>("select token_hash from public.invites");
    expect(rows[0].token_hash).not.toBe(token);
  });

  it("使用回数を超えると使えない", async () => {
    const token = await createInvite(1);
    await redeem(OUTSIDER, token);
    await expect(redeem(OUTSIDER_2, token)).rejects.toThrow("invalid_invite");
    expect(await isMember(OUTSIDER_2)).toBe(false);
  });

  it("複数回使える招待は、回数まで使える", async () => {
    const token = await createInvite(2);
    await redeem(OUTSIDER, token);
    await redeem(OUTSIDER_2, token);
    expect(await usedCount()).toBe(2);
  });

  it("期限切れは使えない", async () => {
    const token = await createInvite();
    await db.query("update public.invites set expires_at = now() - interval '1 second'");
    await expect(redeem(OUTSIDER, token)).rejects.toThrow("invalid_invite");
  });

  it("無効化した招待は使えない", async () => {
    const token = await createInvite();
    await db.query("update public.invites set revoked_at = now()");
    await expect(redeem(OUTSIDER, token)).rejects.toThrow("invalid_invite");
  });

  it("でたらめなトークンは使えない", async () => {
    await createInvite();
    await expect(redeem(OUTSIDER, "0".repeat(64))).rejects.toThrow("invalid_invite");
  });

  it("すでにメンバーなら招待を消費しない", async () => {
    const token = await createInvite();
    await redeem(ALICE, token);
    expect(await usedCount()).toBe(0);
  });

  it("同じ人が2回開いても回数は1回分", async () => {
    const token = await createInvite(5);
    await redeem(OUTSIDER, token);
    await redeem(OUTSIDER, token);
    expect(await usedCount()).toBe(1);
  });

  it("退会の手続き中の人は招待で戻れない", async () => {
    await runAs(db, ALICE, "select public.leave_camp()");
    await expect(redeem(ALICE, await createInvite())).rejects.toThrow("already_left");
  });

  it("未ログインは実行できない", async () => {
    await expect(redeem(null, await createInvite())).rejects.toThrow("permission denied");
  });

  it("利用者は招待の作成も、一覧の読み書きもできない", async () => {
    await createInvite();
    await expect(runAs(db, BOB, "select private.create_invite(99, 99)")).rejects.toThrow("permission denied");
    await expect(runAs(db, BOB, "select * from public.invites")).rejects.toThrow("permission denied");
    await expect(runAs(db, BOB, "update public.invites set max_uses = 99")).rejects.toThrow("permission denied");
  });
});

describe("招待のないアカウントの整理", () => {
  const purge = () => db.query("select private.purge_expired_data()");
  const exists = async (user: string) => (await db.query("select 1 from auth.users where id = $1", [user])).rows.length === 1;

  it("招待のないまま7日たったアカウントを削除する", async () => {
    await db.query("update auth.users set created_at = now() - interval '8 days' where id = $1", [OUTSIDER]);
    await purge();
    expect(await exists(OUTSIDER)).toBe(false);
  });

  it("作成から7日以内なら残す", async () => {
    await db.query("update auth.users set created_at = now() - interval '6 days' where id = $1", [OUTSIDER]);
    await purge();
    expect(await exists(OUTSIDER)).toBe(true);
  });

  it("古いアカウントでもメンバーなら残す", async () => {
    await db.query("update auth.users set created_at = now() - interval '30 days' where id = $1", [ALICE]);
    await purge();
    expect(await exists(ALICE)).toBe(true);
  });
});
