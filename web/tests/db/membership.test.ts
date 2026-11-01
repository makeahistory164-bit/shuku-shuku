import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ALICE, BOB, createDb, OUTSIDER, OWNER, runAs } from "./harness";

let db: PGlite;

beforeEach(async () => {
  db = await createDb();
});

const rpc = (user: string | null, call: string, params: unknown[] = []) =>
  runAs(db, user, `select ${call} as result`, params);

const CALLS: [string, unknown[]][] = [
  ["public.get_today()", []],
  ["public.create_task($1, $2)", ["薪", 2]],
  ["public.update_task($1, $2, $3)", [OWNER, "薪", 2]],
  ["public.complete_task($1)", [OWNER]],
  ["public.undo_completion($1)", [OWNER]],
  ["public.delete_task($1)", [OWNER]],
  ["public.restore_task($1, $2, $3, $4, $5, $6, $7, $8)", [OWNER, "薪", 2, "pending", "2026-01-01", null, 0, "2026-01-01T00:00:00Z"]],
  ["public.update_profile($1)", ["Asia/Tokyo"]],
];

describe("最初のメンバー", () => {
  it("マイグレーションの時点で登録済みの運営者はメンバーになり、そのまま使える", async () => {
    const { rows } = await db.query<{ name: string }>(
      "select c.name from public.camp_members m join public.camps c on c.id = m.camp_id where m.user_id = $1",
      [OWNER],
    );
    expect(rows).toEqual([{ name: "はじまりのキャンプ" }]);
    await expect(rpc(OWNER, "public.get_today()")).resolves.toHaveLength(1);
  });

  it("後から登録しただけの人はメンバーにならない", async () => {
    const { rows } = await db.query("select 1 from public.camp_members where user_id = $1", [OUTSIDER]);
    expect(rows).toEqual([]);
  });
});

describe("メンバー限定", () => {
  it("メンバーでない人は、全ての関数を拒否される", async () => {
    for (const [call, params] of CALLS) {
      await expect(rpc(OUTSIDER, call, params), call).rejects.toThrow("not_a_member");
    }
  });

  it("退会を申請した人も拒否される", async () => {
    await rpc(ALICE, "public.get_today()");
    await db.query("update public.camp_members set left_at = now() where user_id = $1", [ALICE]);
    await expect(rpc(ALICE, "public.get_today()")).rejects.toThrow("not_a_member");
  });

  it("未ログインは実行権限で拒否される", async () => {
    await expect(rpc(null, "public.get_today()")).rejects.toThrow("permission denied");
  });

  it("メンバーでない人の失敗で、データが作られない", async () => {
    await rpc(OUTSIDER, "public.get_today()").catch(() => {});
    const { rows } = await db.query("select 1 from public.profiles where user_id = $1", [OUTSIDER]);
    expect(rows).toEqual([]);
  });
});

describe("キャンプの読み取り", () => {
  it("メンバーは所属キャンプを読め、メンバーでない人は読めない", async () => {
    expect(await runAs(db, ALICE, "select name from public.camps")).toEqual([{ name: "はじまりのキャンプ" }]);
    expect(await runAs(db, OUTSIDER, "select name from public.camps")).toEqual([]);
  });

  it("他の人の所属の行は直接読めない", async () => {
    expect(await runAs(db, ALICE, "select user_id from public.camp_members where user_id = $1", [BOB])).toEqual([]);
  });

  it("キャンプやメンバーへ直接は書き込めない", async () => {
    const attempts = [
      "update public.camps set name = 'x'",
      "update public.camp_members set left_at = null",
      "delete from public.camp_members",
    ];
    for (const sql of attempts) {
      await expect(runAs(db, ALICE, sql), sql).rejects.toThrow("permission denied");
    }
    await expect(
      runAs(db, OUTSIDER, "insert into public.camp_members (user_id, camp_id) select $1, id from public.camps", [OUTSIDER]),
    ).rejects.toThrow("permission denied");
  });

  it("自分でニックネームの列を直接書き換えられない", async () => {
    await expect(runAs(db, ALICE, "update public.profiles set nickname = 'x'")).rejects.toThrow("permission denied");
  });
});

describe("Presence の権限", () => {
  async function campTopic() {
    const { rows } = await db.query<{ id: string }>("select id from public.camps limit 1");
    return `camp:${rows[0].id}`;
  }

  async function canPublish(user: string, topic: string, extension: string) {
    await db.exec("begin");
    try {
      await db.query("select set_config('realtime.topic', $1, true)", [topic]);
      await runAs(db, user, "insert into realtime.messages (topic, extension) values ($1, $2)", [topic, extension]);
      return true;
    } catch {
      return false;
    } finally {
      await db.exec("rollback");
    }
  }

  async function canListen(user: string, topic: string) {
    await db.exec("begin");
    try {
      await db.query("insert into realtime.messages (topic, extension) values ($1, 'presence')", [topic]);
      await db.query("select set_config('realtime.topic', $1, true)", [topic]);
      return (await runAs(db, user, "select id from realtime.messages")).length > 0;
    } finally {
      await db.exec("rollback");
    }
  }

  it("メンバーは所属キャンプのチャンネルで送受信できる", async () => {
    const topic = await campTopic();
    expect(await canPublish(ALICE, topic, "presence")).toBe(true);
    expect(await canPublish(ALICE, topic, "broadcast")).toBe(true);
    expect(await canListen(ALICE, topic)).toBe(true);
  });

  it("メンバーでない人は送受信できない", async () => {
    const topic = await campTopic();
    expect(await canPublish(OUTSIDER, topic, "presence")).toBe(false);
    expect(await canListen(OUTSIDER, topic)).toBe(false);
  });

  it("別のキャンプのチャンネルには入れない", async () => {
    const other = "camp:00000000-0000-4000-8000-0000000000ff";
    expect(await canPublish(ALICE, other, "presence")).toBe(false);
    expect(await canListen(ALICE, other)).toBe(false);
  });

  it("検証用チャンネルの権限は残っていない", async () => {
    expect(await canPublish(ALICE, "presence-probe-allowed", "presence")).toBe(false);
    expect(await canListen(ALICE, "presence-probe-allowed")).toBe(false);
  });

  it("許可していない種類のメッセージは送れない", async () => {
    expect(await canPublish(ALICE, await campTopic(), "other")).toBe(false);
  });
});
