import { beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ALICE, BOB, createDb, OUTSIDER, OWNER, runAs } from "./harness";

let db: PGlite;

beforeEach(async () => {
  db = await createDb();
});

const rpc = (user: string | null, call: string, params: unknown[] = []) =>
  runAs(db, user, `select ${call} as result`, params);
const report = (reporter: string, target: string) => rpc(reporter, "public.report_nickname($1)", [target]);
const hiddenAt = async (user: string) =>
  (await db.query<{ nickname_hidden_at: string | null }>("select nickname_hidden_at from public.profiles where user_id = $1", [user])).rows[0]?.nickname_hidden_at;

async function ageLeave(user: string, days: number) {
  await db.query(`update public.camp_members set left_at = now() - interval '${days} days' where user_id = $1`, [user]);
}

describe("ニックネームの通報", () => {
  const CAROL = "00000000-0000-4000-8000-00000000000e";

  beforeEach(async () => {
    await db.query("insert into auth.users (id) values ($1)", [CAROL]);
    await db.query("insert into public.camp_members (user_id, camp_id) select $1, id from public.camps", [CAROL]);
    await rpc(BOB, "public.set_nickname($1)", ["みなと"]);
  });

  it("3人から届くと仮非表示になる", async () => {
    await report(ALICE, BOB);
    await report(CAROL, BOB);
    expect(await hiddenAt(BOB)).toBeNull();
    await report(OWNER, BOB);
    expect(await hiddenAt(BOB)).not.toBeNull();
  });

  it("同じ人が何度通報しても1件と数える", async () => {
    await report(ALICE, BOB);
    await report(ALICE, BOB);
    await report(ALICE, BOB);
    expect(await hiddenAt(BOB)).toBeNull();
    const { rows } = await db.query("select 1 from public.nickname_reports");
    expect(rows).toHaveLength(1);
  });

  it("自分自身やキャンプ外の人は通報できない", async () => {
    await expect(report(ALICE, ALICE)).rejects.toThrow("invalid_report_target");
    await expect(report(ALICE, OUTSIDER)).rejects.toThrow("invalid_report_target");
  });

  it("メンバーでない人は通報できない", async () => {
    await expect(report(OUTSIDER, BOB)).rejects.toThrow("not_a_member");
  });

  it("名前を変えると仮非表示が解除され、通報も数え直しになる", async () => {
    await report(ALICE, BOB);
    await report(CAROL, BOB);
    await report(OWNER, BOB);
    await rpc(BOB, "public.set_nickname($1)", ["あおい"]);
    expect(await hiddenAt(BOB)).toBeNull();
    await report(ALICE, BOB);
    expect(await hiddenAt(BOB)).toBeNull();
  });

  it("同じ名前を設定し直しても、仮非表示は解除されない", async () => {
    await report(ALICE, BOB);
    await report(CAROL, BOB);
    await report(OWNER, BOB);
    await rpc(BOB, "public.set_nickname($1)", ["みなと"]);
    expect(await hiddenAt(BOB)).not.toBeNull();
  });

  it("同じ名前を設定し直しても、届いている通報は消えない", async () => {
    await report(ALICE, BOB);
    await report(CAROL, BOB);
    await rpc(BOB, "public.set_nickname($1)", ["みなと"]);
    await report(OWNER, BOB);
    expect(await hiddenAt(BOB)).not.toBeNull();
  });

  it("別の名前を経由しても、非表示になった名前には戻せない", async () => {
    await report(ALICE, BOB);
    await report(CAROL, BOB);
    await report(OWNER, BOB);
    await rpc(BOB, "public.set_nickname($1)", ["あおい"]);
    await expect(rpc(BOB, "public.set_nickname($1)", ["みなと"])).rejects.toThrow("nickname_hidden");
    expect(await hiddenAt(BOB)).toBeNull();
  });

  it("非表示になった名前の記録は利用者から読めない", async () => {
    await expect(runAs(db, BOB, "select * from private.hidden_nicknames")).rejects.toThrow("permission denied");
  });

  it("通報の一覧は誰も直接読めない", async () => {
    await report(ALICE, BOB);
    await expect(runAs(db, BOB, "select * from public.nickname_reports")).rejects.toThrow("permission denied");
  });
});

describe("退会", () => {
  it("退会するとすぐに使えなくなる", async () => {
    await rpc(ALICE, "public.leave_camp()");
    await expect(rpc(ALICE, "public.get_today()")).rejects.toThrow("not_a_member");
  });

  it("7日以内なら戻れる", async () => {
    await rpc(ALICE, "public.leave_camp()");
    await ageLeave(ALICE, 6);
    await rpc(ALICE, "public.cancel_leave()");
    await expect(rpc(ALICE, "public.get_today()")).resolves.toHaveLength(1);
  });

  it("7日を過ぎると戻れない", async () => {
    await rpc(ALICE, "public.leave_camp()");
    await ageLeave(ALICE, 8);
    await expect(rpc(ALICE, "public.cancel_leave()")).rejects.toThrow("leave_not_cancellable");
  });

  it("退会していない人やメンバーでない人は取り消せない", async () => {
    await expect(rpc(ALICE, "public.cancel_leave()")).rejects.toThrow("leave_not_cancellable");
    await expect(rpc(OUTSIDER, "public.cancel_leave()")).rejects.toThrow("leave_not_cancellable");
  });

  it("未ログインは実行できない", async () => {
    await expect(rpc(null, "public.leave_camp()")).rejects.toThrow("permission denied");
    await expect(rpc(null, "public.cancel_leave()")).rejects.toThrow("permission denied");
  });
});

describe("期限切れデータの削除", () => {
  async function seed(user: string) {
    await rpc(user, "public.set_nickname($1)", [user === ALICE ? "ひろ" : "みなと"]);
    const task = await runAs<{ result: { id: string } }>(db, user, "select public.create_task('秘密', 2) as result");
    await rpc(user, "public.complete_task($1)", [task[0].result.id]);
  }
  const count = async (table: string, user: string) =>
    (await db.query(`select 1 from ${table} where user_id = $1`, [user])).rows.length;
  const purge = () => db.query("select private.purge_expired_data()");

  it("7日を過ぎた人の個人データを全て消し、キャンプの合計は残す", async () => {
    await seed(ALICE);
    await seed(BOB);
    await rpc(ALICE, "public.leave_camp()");
    await ageLeave(ALICE, 8);
    await purge();

    for (const table of ["auth.users", "public.tasks", "public.profiles", "public.daily_logs", "public.camp_members", "public.camp_daily_visits"]) {
      const column = table === "auth.users" ? "id" : "user_id";
      const { rows } = await db.query(`select 1 from ${table} where ${column} = $1`, [ALICE]);
      expect(rows, table).toEqual([]);
    }
    const { rows } = await db.query<{ wood_count: number }>("select wood_count from public.camp_daily_stats");
    expect(rows[0].wood_count).toBe(2);
  });

  it("他の人のデータは消さない", async () => {
    await seed(ALICE);
    await seed(BOB);
    await rpc(ALICE, "public.leave_camp()");
    await ageLeave(ALICE, 8);
    await purge();
    expect(await count("public.tasks", BOB)).toBe(1);
    expect(await count("public.camp_members", BOB)).toBe(1);
  });

  it("7日以内の人は消さない", async () => {
    await seed(ALICE);
    await rpc(ALICE, "public.leave_camp()");
    await ageLeave(ALICE, 6);
    await purge();
    expect(await count("public.tasks", ALICE)).toBe(1);
  });

  it("退会後に名前が空く", async () => {
    await seed(ALICE);
    await rpc(ALICE, "public.leave_camp()");
    await ageLeave(ALICE, 8);
    await purge();
    await expect(rpc(BOB, "public.set_nickname($1)", ["ひろ"])).resolves.toHaveLength(1);
  });

  it("古い来訪の記録を消す", async () => {
    await seed(ALICE);
    await db.query("update public.camp_daily_visits set date = date - 5");
    await purge();
    expect(await count("public.camp_daily_visits", ALICE)).toBe(0);
  });

  it("利用者は削除の処理を呼べない", async () => {
    await expect(runAs(db, ALICE, "select private.purge_expired_data()")).rejects.toThrow("permission denied");
  });
});
