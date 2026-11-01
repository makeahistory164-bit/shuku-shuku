import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ALICE, BOB, createDb, runAs } from "./harness";

type Task = { id: string; title: string; status: string; assigned_date: string };
type Today = {
  date: string;
  heat: number;
  fire_state: string;
  completed_count: number;
  tasks: Task[];
};

let db: PGlite;

beforeEach(async () => {
  db = await createDb();
});

async function rpc<T = unknown>(user: string | null, call: string, params: unknown[] = []) {
  const rows = await runAs<{ result: T }>(db, user, `select ${call} as result`, params);
  return rows[0].result;
}

const today = (user = ALICE) => rpc<Today>(user, "public.get_today()");
const create = (title: string, weight: number, user = ALICE) =>
  rpc<Task>(user, "public.create_task($1, $2)", [title, weight]);
const complete = (id: string, user = ALICE) =>
  rpc<Record<string, unknown> | null>(user, "public.complete_task($1)", [id]);

describe("薪のCRUD", () => {
  it("追加すると今日の薪に並ぶ。名前の空白は整える", async () => {
    await create("  資料   作り ", 2);
    const { tasks } = await today();
    expect(tasks.map((t) => t.title)).toEqual(["資料 作り"]);
  });

  it("空の名前、61文字、範囲外の大きさは拒否する", async () => {
    await expect(create("   ", 2)).rejects.toThrow("invalid_title");
    await expect(create("あ".repeat(61), 2)).rejects.toThrow("invalid_title");
    await expect(create("薪", 4)).rejects.toThrow("invalid_weight");
  });

  it("未完了は5本まで。1本終えると次を置ける", async () => {
    const tasks = [];
    for (let i = 1; i <= 5; i += 1) tasks.push(await create(String(i), 2));
    await expect(create("6", 2)).rejects.toThrow("pending_limit");
    await complete(tasks[0].id);
    await expect(create("6", 2)).resolves.toMatchObject({ title: "6" });
  });

  it("元に戻すときも未完了5本を超えない", async () => {
    const tasks = [];
    for (let i = 1; i <= 5; i += 1) tasks.push(await create(String(i), 2));
    const row = (await today()).tasks[0] as Task & { weight: number; completed_at: string | null; sort_order: number; created_at: string };
    await rpc(ALICE, "public.delete_task($1)", [row.id]);
    await create("代わり", 2);
    await expect(
      rpc(ALICE, "public.restore_task($1, $2, $3, $4, $5, $6, $7, $8)", [row.id, row.title, row.weight, row.status, row.assigned_date, row.completed_at, row.sort_order, row.created_at]),
    ).rejects.toThrow("pending_limit");
  });

  it("その日の薪は完了済みを含めて20本まで", async () => {
    for (let i = 1; i <= 20; i += 1) await complete((await create(String(i), 2)).id);
    await expect(create("21", 2)).rejects.toThrow("task_limit");
  });

  it("削除するとサーバーから消える", async () => {
    const task = await create("消す", 1);
    await rpc(ALICE, "public.delete_task($1)", [task.id]);
    expect((await today()).tasks).toEqual([]);
    expect((await db.query("select * from public.tasks")).rows).toEqual([]);
  });
});

describe("火力", () => {
  it("完了で加算し、演出に必要な値を返す", async () => {
    const task = await create("大", 3);
    expect(await complete(task.id)).toMatchObject({
      weight: 3,
      previous_heat: 0,
      next_heat: 3,
      previous_fire_state: "ember",
      next_fire_state: "normal",
      relit: true,
    });
    expect(await today()).toMatchObject({ heat: 3, fire_state: "normal", completed_count: 1 });
  });

  it("二重に完了しても二重に増えない", async () => {
    const task = await create("薪", 2);
    await complete(task.id);
    expect(await complete(task.id)).toBeNull();
    expect((await today()).heat).toBe(2);
  });

  it("完了を取り消すと減り、二重に取り消しても減りすぎない", async () => {
    const task = await create("薪", 2);
    await complete(task.id);
    await rpc(ALICE, "public.undo_completion($1)", [task.id]);
    await rpc(ALICE, "public.undo_completion($1)", [task.id]);
    expect(await today()).toMatchObject({ heat: 0, completed_count: 0 });
  });

  it("完了済みの大きさを変えると差分を反映する", async () => {
    const task = await create("薪", 1);
    await complete(task.id);
    await rpc(ALICE, "public.update_task($1, $2, $3)", [task.id, "薪", 3]);
    expect((await today()).heat).toBe(3);
  });

  it("完了済みの薪を消しても火力は減らず、元に戻しても増えない", async () => {
    const task = await create("薪", 2);
    await complete(task.id);
    const row = (await today()).tasks[0] as Task & {
      weight: number;
      completed_at: string;
      sort_order: number;
      created_at: string;
    };
    await rpc(ALICE, "public.delete_task($1)", [task.id]);
    expect((await today()).heat).toBe(2);

    await rpc(
      ALICE,
      "public.restore_task($1, $2, $3, $4, $5, $6, $7, $8)",
      [row.id, row.title, row.weight, row.status, row.assigned_date, row.completed_at, row.sort_order, row.created_at],
    );
    const after = await today();
    expect(after.heat).toBe(2);
    expect(after.tasks.map((t) => t.id)).toEqual([task.id]);
  });
});

describe("繰り越し", () => {
  async function moveToPast(id: string) {
    await db.query("update public.tasks set assigned_date = assigned_date - 2 where id = $1", [id]);
  }

  it("過去の未完了の薪は今日に移る", async () => {
    const task = await create("残り", 1);
    await moveToPast(task.id);
    expect((await today()).tasks.map((t) => t.id)).toEqual([task.id]);
  });

  it("過去の完了済みの薪は移らない", async () => {
    const task = await create("済み", 1);
    await complete(task.id);
    await moveToPast(task.id);
    expect((await today()).tasks).toEqual([]);
  });
});

describe("日付の判定", () => {
  async function appDate(at: string, zone: string, hour: number) {
    const { rows } = await db.query<{ d: string }>(
      "select private.app_date_at($1::timestamptz, $2, $3)::text as d",
      [at, zone, hour],
    );
    return rows[0].d;
  }

  it("境界時刻の前は前日、以後は当日", async () => {
    expect(await appDate("2026-11-01T03:59:00+09:00", "Asia/Tokyo", 4)).toBe("2026-10-31");
    expect(await appDate("2026-11-01T04:00:00+09:00", "Asia/Tokyo", 4)).toBe("2026-11-01");
  });

  it("利用者のタイムゾーンで判定する", async () => {
    expect(await appDate("2026-11-01T12:00:00Z", "Asia/Tokyo", 0)).toBe("2026-11-01");
    expect(await appDate("2026-11-01T02:00:00Z", "America/New_York", 0)).toBe("2026-10-31");
  });

  it("不正なタイムゾーンは保存できない", async () => {
    await expect(rpc(ALICE, "public.update_profile($1)", ["Mars/Base"])).rejects.toThrow(
      "invalid_timezone",
    );
    await expect(rpc(ALICE, "public.update_profile($1)", ["Asia/Tokyo"])).resolves.toMatchObject({
      timezone: "Asia/Tokyo",
    });
  });
});

describe("権限", () => {
  let aliceTask: Task;

  beforeEach(async () => {
    aliceTask = await create("Aliceの秘密", 2);
    await today();
  });

  it("他人の行は読めない", async () => {
    for (const table of ["tasks", "daily_logs", "profiles"]) {
      expect(await runAs(db, BOB, `select * from public.${table} where user_id = $1`, [ALICE])).toEqual([]);
      expect((await runAs(db, ALICE, `select * from public.${table}`)).length).toBeGreaterThan(0);
    }
  });

  it("get_today に他人の薪は含まれない", async () => {
    expect((await today(BOB)).tasks).toEqual([]);
  });

  it("他人の薪は関数でも変更できない", async () => {
    await expect(complete(aliceTask.id, BOB)).rejects.toThrow("task_not_found");
    await expect(rpc(BOB, "public.undo_completion($1)", [aliceTask.id])).rejects.toThrow("task_not_found");
    await expect(rpc(BOB, "public.delete_task($1)", [aliceTask.id])).rejects.toThrow("task_not_found");
    await expect(rpc(BOB, "public.update_task($1, $2, $3)", [aliceTask.id, "乗っ取り", 3])).rejects.toThrow(
      "task_not_found",
    );
    const { rows } = await db.query<{ title: string; status: string }>("select title, status from public.tasks");
    expect(rows).toEqual([{ title: "Aliceの秘密", status: "pending" }]);
  });

  it("本人でもテーブルへ直接は書き込めない", async () => {
    const attempts = [
      ["update public.tasks set title = 'x'", []],
      ["delete from public.tasks", []],
      ["insert into public.tasks (user_id, title, weight, assigned_date) values ($1, 'x', 1, now())", [ALICE]],
      ["update public.daily_logs set heat = 9", []],
      ["update public.profiles set day_boundary_hour = 0", []],
    ] as const;
    for (const [sql, params] of attempts) {
      await expect(runAs(db, ALICE, sql, [...params])).rejects.toThrow("permission denied");
    }
  });

  it("未ログインでは読めず、関数も実行できない", async () => {
    await expect(runAs(db, null, "select * from public.tasks")).rejects.toThrow("permission denied");
    await expect(rpc(null, "public.get_today()")).rejects.toThrow("permission denied");
    await expect(rpc(null, "public.create_task($1, $2)", ["x", 1])).rejects.toThrow("permission denied");
  });

  it("ログインした利用者も内部用の関数は呼べない", async () => {
    await expect(rpc(ALICE, "private.carry_over($1, now()::date)", [ALICE])).rejects.toThrow("permission denied");
  });

  it("restore_task で他人の薪を上書きできず、未来の日付にも置けない", async () => {
    const args = [aliceTask.id, "乗っ取り", 1, "pending", aliceTask.assigned_date, null, 0, new Date().toISOString()];
    const call = "public.restore_task($1, $2, $3, $4, $5, $6, $7, $8)";
    await expect(rpc(BOB, call, args)).rejects.toThrow();
    const { rows } = await db.query<{ title: string }>("select title from public.tasks");
    expect(rows).toEqual([{ title: "Aliceの秘密" }]);

    await expect(
      rpc(BOB, call, ["00000000-0000-4000-8000-000000000999", "未来", 1, "pending", "2099-01-01", null, 0, new Date().toISOString()]),
    ).rejects.toThrow("invalid_date");
  });
});
