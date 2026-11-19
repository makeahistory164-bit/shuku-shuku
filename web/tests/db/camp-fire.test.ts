import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ALICE, BOB, createDb, OUTSIDER, runAs } from "./harness";

type CampState = {
  camp_id: string;
  name: string;
  wood_count: number;
  visitor_count: number;
  fire_state: string;
  members: { user_id: string; nickname: string | null }[];
  working_ids: string[];
};

let db: PGlite;

beforeEach(async () => {
  db = await createDb();
});

async function rpc<T>(user: string | null, call: string, params: unknown[] = []) {
  const rows = await runAs<{ result: T }>(db, user, `select ${call} as result`, params);
  return rows[0].result;
}
const camp = (user = ALICE) => rpc<CampState>(user, "public.get_camp_state()");
const create = (user: string, title = "薪") => rpc<{ id: string }>(user, "public.create_task($1, 2)", [title]);
const complete = (id: string, user: string) =>
  rpc<{ previous_fire_state: string; next_fire_state: string; relit: boolean } | null>(user, "public.complete_task($1)", [id]);
const done = async (user: string, title = "薪") => complete((await create(user, title)).id, user);

describe("共通の火", () => {
  it("誰も完了していないときは種火", async () => {
    expect(await camp()).toMatchObject({ name: "はじまりのキャンプ", wood_count: 0, visitor_count: 0, fire_state: "ember" });
  });

  it("2人の完了が同じ火に積み上がり、どちらからも同じ値が見える", async () => {
    await done(ALICE);
    await done(BOB);
    for (const user of [ALICE, BOB]) {
      expect(await camp(user)).toMatchObject({ wood_count: 2, visitor_count: 2, fire_state: "normal" });
    }
  });

  it("1人あたりの本数で段階が決まる", async () => {
    await rpc(ALICE, "public.start_work()");
    await rpc(BOB, "public.start_work()");
    expect((await camp()).fire_state).toBe("ember");
    await done(ALICE);
    expect((await camp()).fire_state).toBe("weak");
    await done(ALICE, "2");
    expect((await camp()).fire_state).toBe("normal");
    await done(ALICE, "3");
    await done(BOB, "4");
    expect((await camp()).fire_state).toBe("strong");
  });

  it("完了の結果は共通の火の変化を返す", async () => {
    await rpc(BOB, "public.start_work()");
    expect(await done(ALICE)).toMatchObject({ previous_fire_state: "ember", next_fire_state: "weak", relit: true });
    expect(await done(ALICE, "2")).toMatchObject({ previous_fire_state: "weak", next_fire_state: "normal", relit: false });
  });

  it("同じ人の作業開始と完了を二重に数えない", async () => {
    await rpc(ALICE, "public.start_work()");
    await rpc(ALICE, "public.start_work()");
    await done(ALICE);
    await done(ALICE, "2");
    expect(await camp()).toMatchObject({ visitor_count: 1, wood_count: 2 });
  });

  it("二重に完了しても合計は増えない", async () => {
    const task = await create(ALICE);
    await complete(task.id, ALICE);
    expect(await complete(task.id, ALICE)).toBeNull();
    expect((await camp()).wood_count).toBe(1);
  });

  it("取り消すと合計が減り、来た人の数は変わらない", async () => {
    const task = await create(ALICE);
    await complete(task.id, ALICE);
    await rpc(ALICE, "public.undo_completion($1)", [task.id]);
    expect(await camp()).toMatchObject({ wood_count: 0, visitor_count: 1, fire_state: "ember" });
  });

  it("二重に取り消しても合計は減りすぎない", async () => {
    const a = await create(ALICE);
    await done(BOB);
    await complete(a.id, ALICE);
    await rpc(ALICE, "public.undo_completion($1)", [a.id]);
    await rpc(ALICE, "public.undo_completion($1)", [a.id]);
    expect((await camp()).wood_count).toBe(1);
  });

  it("前の日に完了した薪を取り消しても、今日の合計は減らない", async () => {
    const task = await create(ALICE);
    await complete(task.id, ALICE);
    await db.query("update public.tasks set completed_at = completed_at - interval '2 days' where id = $1", [task.id]);
    await rpc(ALICE, "public.undo_completion($1)", [task.id]);
    expect((await camp()).wood_count).toBe(1);
  });

  it("完了済みの薪を消しても合計は減らない", async () => {
    const task = await create(ALICE);
    await complete(task.id, ALICE);
    await rpc(ALICE, "public.delete_task($1)", [task.id]);
    expect((await camp()).wood_count).toBe(1);
  });

  it("日付は日本時間の午前4時で変わる", async () => {
    const date = async (at: string) =>
      (await db.query<{ d: string }>("select private.camp_date_at($1::timestamptz)::text as d", [at])).rows[0].d;
    expect(await date("2026-11-03T03:59:00+09:00")).toBe("2026-11-02");
    expect(await date("2026-11-03T04:00:00+09:00")).toBe("2026-11-03");
  });

  it("前の日の合計は今日の火に影響しない", async () => {
    await done(ALICE);
    await db.query("update public.camp_daily_stats set date = date - 1");
    await db.query("update public.camp_daily_visits set date = date - 1");
    expect(await camp()).toMatchObject({ wood_count: 0, visitor_count: 0, fire_state: "ember" });
  });
});

describe("メンバーの一覧", () => {
  beforeEach(async () => {
    await rpc(ALICE, "public.set_nickname($1)", ["ひろ"]);
    await rpc(BOB, "public.set_nickname($1)", ["みなと"]);
  });

  it("同じキャンプのニックネームが見える", async () => {
    const names = (await camp()).members.flatMap((m) => m.nickname ?? []).sort();
    expect(names).toEqual(["ひろ", "みなと"].sort());
  });

  it("仮非表示の名前は渡さない", async () => {
    await db.query("update public.profiles set nickname_hidden_at = now() where user_id = $1", [BOB]);
    const bob = (await camp()).members.find((m) => m.user_id === BOB);
    expect(bob?.nickname).toBeNull();
  });

  it("退会を申請した人は一覧に出ない", async () => {
    await db.query("update public.camp_members set left_at = now() where user_id = $1", [BOB]);
    expect((await camp()).members.map((m) => m.user_id)).not.toContain(BOB);
  });

  it("タスクの名前や本数は含まない", async () => {
    await done(ALICE, "秘密のタスク");
    const text = JSON.stringify(await camp(BOB));
    expect(text).not.toContain("秘密のタスク");
    expect(text).not.toContain("completed_count");
  });
});

describe("権限", () => {
  it("メンバーでない人は読めず、作業開始もできない", async () => {
    await expect(camp(OUTSIDER)).rejects.toThrow("not_a_member");
    await expect(rpc(OUTSIDER, "public.start_work()")).rejects.toThrow("not_a_member");
  });

  it("未ログインは実行できない", async () => {
    await expect(rpc(null, "public.get_camp_state()")).rejects.toThrow("permission denied");
    await expect(rpc(null, "public.start_work()")).rejects.toThrow("permission denied");
  });

  it("合計や来た人の記録を、テーブルから直接読み書きできない", async () => {
    for (const sql of [
      "select * from public.camp_daily_stats",
      "select * from public.camp_daily_visits",
      "update public.camp_daily_stats set wood_count = 99",
    ]) {
      await expect(runAs(db, ALICE, sql), sql).rejects.toThrow("permission denied");
    }
  });
});

describe("元に戻す（削除の取り消し）", () => {
  it("消していない薪や、作り話の内容は戻せない", async () => {
    await expect(rpc(ALICE, "public.restore_task($1)", ["00000000-0000-4000-8000-000000000999"])).rejects.toThrow("task_not_found");
    await expect(
      rpc(ALICE, "public.restore_task($1, $2, $3, $4, $5, $6, $7, $8)", [
        "00000000-0000-4000-8000-000000000999", "偽", 1, "done", "2026-01-01", new Date().toISOString(), 0, new Date().toISOString(),
      ]),
    ).rejects.toThrow();
  });

  it("消して戻して取り消しても、他の人の薪の分まで減らせない", async () => {
    await done(BOB);
    const task = await create(ALICE);
    await complete(task.id, ALICE);
    for (let i = 0; i < 3; i += 1) {
      await rpc(ALICE, "public.delete_task($1)", [task.id]);
      await rpc(ALICE, "public.restore_task($1)", [task.id]);
      await rpc(ALICE, "public.undo_completion($1)", [task.id]);
      await rpc(ALICE, "public.delete_task($1)", [task.id]);
      await rpc(ALICE, "public.restore_task($1)", [task.id]);
    }
    expect((await camp()).wood_count).toBe(1);
  });

  it("同じ削除は1回しか戻せない", async () => {
    const task = await create(ALICE);
    await rpc(ALICE, "public.delete_task($1)", [task.id]);
    await rpc(ALICE, "public.restore_task($1)", [task.id]);
    await rpc(ALICE, "public.delete_task($1)", [task.id]).catch(() => {});
    await db.query("delete from private.deleted_tasks");
    await expect(rpc(ALICE, "public.restore_task($1)", [task.id])).rejects.toThrow("task_not_found");
  });

  it("10分を過ぎた削除は戻せない", async () => {
    const task = await create(ALICE);
    await rpc(ALICE, "public.delete_task($1)", [task.id]);
    await db.query("update private.deleted_tasks set deleted_at = now() - interval '11 minutes'");
    await expect(rpc(ALICE, "public.restore_task($1)", [task.id])).rejects.toThrow("task_not_found");
  });
});

describe("更新の知らせ", () => {
  const sent = async () =>
    (await db.query<{ topic: string; event: string }>("select topic, event from realtime.sent")).rows;

  it("共通の火が変わるとサーバーが所属キャンプへ知らせる", async () => {
    const topic = `camp:${(await camp()).camp_id}`;
    await db.query("delete from realtime.sent");
    await done(ALICE);
    expect((await sent()).length).toBeGreaterThan(0);
    expect(await sent()).toContainEqual({ topic, event: "camp-updated" });
  });

  it("メンバーは自分で知らせを送れない", async () => {
    await expect(
      runAs(db, ALICE, "select realtime.send('{}'::jsonb, 'camp-updated', 'camp:x', true)"),
    ).rejects.toThrow("permission denied");
  });
});

describe("作業中の記録", () => {
  const working = async (user = ALICE) => (await camp(user)).working_ids;

  it("作業を始めた本人だけが作業中として返る", async () => {
    expect(await working()).toEqual([]);
    await rpc(BOB, "public.start_work()");
    expect(await working(ALICE)).toEqual([BOB]);
  });

  it("休むと作業中から外れる", async () => {
    await rpc(BOB, "public.start_work()");
    await rpc(BOB, "public.stop_work()");
    expect(await working()).toEqual([]);
  });

  it("3分以上更新がなければ作業中とみなさず、更新すると戻る", async () => {
    await rpc(BOB, "public.start_work()");
    await db.query("update public.camp_working set last_seen_at = now() - interval '4 minutes'");
    expect(await working()).toEqual([]);
    await rpc(BOB, "public.keep_working()");
    expect(await working()).toEqual([BOB]);
  });

  it("退会した人は作業中に含めない", async () => {
    await rpc(BOB, "public.start_work()");
    await db.query("update public.camp_members set left_at = now() where user_id = $1", [BOB]);
    expect(await working()).toEqual([]);
  });

  it("作業中の記録は直接読み書きできず、メンバーでない人は記録できない", async () => {
    await expect(runAs(db, ALICE, "select * from public.camp_working")).rejects.toThrow("permission denied");
    await expect(
      runAs(db, ALICE, "insert into public.camp_working (user_id, camp_id) values ($1, (select id from public.camps limit 1))", [BOB]),
    ).rejects.toThrow("permission denied");
    await expect(rpc(OUTSIDER, "public.keep_working()")).rejects.toThrow("not_a_member");
  });

  it("始めたときとやめたときは知らせ、定期的な更新では知らせない", async () => {
    const count = async () => (await db.query("select 1 from realtime.sent")).rows.length;
    await rpc(BOB, "public.start_work()");
    await db.query("delete from realtime.sent");
    await rpc(BOB, "public.keep_working()");
    expect(await count()).toBe(0);
    await rpc(BOB, "public.stop_work()");
    expect(await count()).toBe(1);
  });
});
