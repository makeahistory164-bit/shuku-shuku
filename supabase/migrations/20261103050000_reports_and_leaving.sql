-- C6：ニックネームの通報、退会、期限切れデータの削除（W-05、W-12、W-15）

create table public.nickname_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  target_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- 同じ人からの通報は、対応が済むまで1件と数える
create unique index nickname_reports_open_idx
  on public.nickname_reports (reporter_id, target_id) where resolved_at is null;

alter table public.nickname_reports enable row level security;
revoke all on public.nickname_reports from anon, authenticated;

create function public.report_nickname(p_target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  open_reports integer;
begin
  if p_target = uid or not exists (
    select 1 from public.camp_members
    where user_id = p_target and left_at is null and camp_id = private.camp_of(uid)
  ) then
    raise exception 'invalid_report_target';
  end if;

  insert into public.nickname_reports (reporter_id, target_id)
  values (uid, p_target)
  on conflict (reporter_id, target_id) where resolved_at is null do nothing;

  select count(*) into open_reports from public.nickname_reports
  where target_id = p_target and resolved_at is null;

  -- 3人から届いたら、運営者の確認を待たずに仮非表示にする
  if open_reports >= 3 then
    update public.profiles
    set nickname_hidden_at = coalesce(nickname_hidden_at, now())
    where user_id = p_target;
  end if;
end;
$$;

-- 名前を変えると、それまでの通報は解決済みにする
create or replace function public.set_nickname(p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  clean_name text := private.normalize_nickname(p_name);
  profile public.profiles;
begin
  insert into public.profiles (user_id) values (uid) on conflict (user_id) do nothing;

  update public.profiles
  set nickname = clean_name, nickname_hidden_at = null, updated_at = now()
  where user_id = uid
  returning * into profile;

  update public.nickname_reports set resolved_at = now()
  where target_id = uid and resolved_at is null;

  return to_jsonb(profile) - 'user_id';
exception
  when unique_violation then
    raise exception 'nickname_taken';
end;
$$;

-- 退会：すぐにキャンプから消える。7日以内なら戻れる
create function public.leave_camp() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
begin
  update public.camp_members set left_at = now() where user_id = uid;
end;
$$;

-- 退会を申請した人も呼べるよう、メンバーの確認はここで個別に行う
create function public.cancel_leave() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  update public.camp_members set left_at = null
  where user_id = uid and left_at is not null and left_at > now() - interval '7 days';

  if not found then
    raise exception 'leave_not_cancellable';
  end if;
end;
$$;

-- 期限切れのデータを削除する。定期実行で呼ぶ
create function private.purge_expired_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- 関連する個人のデータは外部キーで一緒に消える。キャンプの日別合計は個人を含まないので残る
  delete from auth.users
  where id in (
    select user_id from public.camp_members
    where left_at is not null and left_at <= now() - interval '7 days'
  );

  -- 誰がいつ来たかを長く残さない
  delete from public.camp_daily_visits
  where date < private.camp_date_at(now()) - 1;
end;
$$;

revoke all on all functions in schema private from public;

revoke all on function
  public.report_nickname(uuid),
  public.leave_camp(),
  public.cancel_leave()
from public, anon;

grant execute on function
  public.report_nickname(uuid),
  public.leave_camp(),
  public.cancel_leave()
to authenticated;

-- 日本時間の午前4時に実行する。テスト環境など pg_cron がない場所では登録しない
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    execute $job$
      select cron.schedule('purge-expired-data', '0 19 * * *', 'select private.purge_expired_data()')
    $job$;
  end if;
end;
$$;
