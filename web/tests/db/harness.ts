import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS_DIR = join(import.meta.dirname, "../../../supabase/migrations");

// Supabase が用意する auth スキーマとロールだけを最小限で再現する
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  grant usage on schema auth to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  create table auth.users (id uuid primary key, created_at timestamptz not null default now());
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant execute on function auth.uid() to anon, authenticated;

  create schema realtime;
  grant usage on schema realtime to anon, authenticated;
  create table realtime.messages (id serial primary key, topic text, extension text);
  alter table realtime.messages enable row level security;
  grant select, insert on realtime.messages to authenticated;
  grant usage on realtime.messages_id_seq to authenticated;
  create function realtime.topic() returns text language sql stable as $$
    select nullif(current_setting('realtime.topic', true), '')
  $$;
  grant execute on function realtime.topic() to anon, authenticated;
  -- サーバーからの Broadcast。本物と同じく、利用者からは直接呼べない
  create table realtime.sent (topic text, event text);
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
  returns void language sql as $$ insert into realtime.sent (topic, event) values (topic, event) $$;
  revoke all on function realtime.send(jsonb, text, text, boolean) from public;
`;

export const ALICE = "00000000-0000-4000-8000-00000000000a";
export const BOB = "00000000-0000-4000-8000-00000000000b";
// 登録はしているが、キャンプのメンバーではない人
export const OUTSIDER = "00000000-0000-4000-8000-00000000000c";
// 運営者：マイグレーションの時点で既に登録されていた人
export const OWNER = "00000000-0000-4000-8000-00000000000d";

export async function createDb() {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.query("insert into auth.users (id) values ($1)", [OWNER]);
  for (const file of readdirSync(MIGRATIONS_DIR).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
  }
  await db.query("insert into auth.users (id) values ($1), ($2), ($3)", [ALICE, BOB, OUTSIDER]);
  await db.query(
    "insert into public.camp_members (user_id, camp_id) select u, (select id from public.camps limit 1) from unnest($1::uuid[]) u",
    [[ALICE, BOB]],
  );
  return db;
}

// 指定した利用者として1つのSQLを実行する。user が null なら未ログイン
export async function runAs<T>(
  db: PGlite,
  user: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  await db.exec(`set role ${user ? "authenticated" : "anon"}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role");
  }
}
