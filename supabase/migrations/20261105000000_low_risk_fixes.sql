-- セキュリティレビューの低リスクの指摘への対応
-- 1. 「作業中」の表示を、本人がサーバーに記録した状態で裏付ける（Presence のキーは名乗れてしまうため）
-- 2. 同じ名前を設定し直すだけでは、通報や仮非表示を解除しない

-- 1. 作業中の記録 ------------------------------------------------------------

-- 本人だけが関数を通して書き込む。一定時間更新がなければ作業中とみなさない
create table public.camp_working (
  user_id uuid primary key references auth.users (id) on delete cascade,
  camp_id uuid not null references public.camps (id) on delete cascade,
  last_seen_at timestamptz not null default now()
);

alter table public.camp_working enable row level security;
revoke all on public.camp_working from anon, authenticated;

-- 作業を始めたとき：来た人として数え、作業中として記録する
create or replace function public.start_work() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  camp uuid := private.camp_of(uid);
begin
  perform private.record_visit(uid, camp, private.camp_date_at(now()));

  insert into public.camp_working (user_id, camp_id, last_seen_at)
  values (uid, camp, now())
  on conflict (user_id) do update set camp_id = excluded.camp_id, last_seen_at = now();
end;
$$;

-- 作業中に定期的に呼ぶ。記録がなければ（期限切れで消えていても）作り直す
create function public.keep_working() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
begin
  insert into public.camp_working (user_id, camp_id, last_seen_at)
  values (uid, private.camp_of(uid), now())
  on conflict (user_id) do update set last_seen_at = now();
end;
$$;

create function public.stop_work() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
begin
  delete from public.camp_working where user_id = uid;
end;
$$;

-- 作業中とみなす人：最後の記録から3分以内のメンバー
create or replace function public.get_camp_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  camp uuid := private.camp_of(uid);
  today date := private.camp_date_at(now());
  stats public.camp_daily_stats;
begin
  select * into stats from public.camp_daily_stats where camp_id = camp and date = today;

  return jsonb_build_object(
    'camp_id', camp,
    'name', (select name from public.camps where id = camp),
    'date', today,
    'wood_count', coalesce(stats.wood_count, 0),
    'visitor_count', coalesce(stats.visitor_count, 0),
    'fire_state', private.camp_fire_state(coalesce(stats.wood_count, 0), coalesce(stats.visitor_count, 0)),
    -- 他の人の情報はここで渡す分だけ。Presence の内容は信用しない
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', m.user_id,
        'nickname', case when p.nickname_hidden_at is null then p.nickname end,
        'buddy_kind', coalesce(p.buddy_kind, 'fox')
      ))
      from public.camp_members m
      left join public.profiles p on p.user_id = m.user_id
      where m.camp_id = camp and m.left_at is null
    ), '[]'::jsonb),
    'working_ids', coalesce((
      select jsonb_agg(w.user_id)
      from public.camp_working w
      join public.camp_members m on m.user_id = w.user_id and m.camp_id = w.camp_id and m.left_at is null
      where w.camp_id = camp and w.last_seen_at > now() - interval '3 minutes'
    ), '[]'::jsonb)
  );
end;
$$;

-- 作業を始めた・やめたときだけ知らせる（定期的な更新では知らせない）
create function private.on_working_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform private.notify_camp(old.camp_id);
  elsif tg_op = 'INSERT' or old.last_seen_at < now() - interval '3 minutes' then
    -- 期限切れから戻ったときも、他の人には新しく来たように見える
    perform private.notify_camp(new.camp_id);
  end if;
  return null;
end;
$$;

create trigger camp_working_notify
  after insert or update or delete on public.camp_working
  for each row execute function private.on_working_changed();

-- 古い記録は、期限切れデータの削除のときに一緒に片付ける
create or replace function private.purge_expired_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- 関連する個人のデータは外部キーで一緒に消える。キャンプの日別合計は個人を含まないので残る
  delete from auth.users
  where id in (
    select user_id from public.camp_members
    where left_at is not null and left_at <= now() - interval '7 days'
  );

  delete from auth.users u
  where u.created_at <= now() - interval '7 days'
    and not exists (select 1 from public.camp_members m where m.user_id = u.id);

  -- 誰がいつ来たかを長く残さない
  delete from public.camp_daily_visits
  where date < private.camp_date_at(now()) - 1;

  delete from public.camp_working
  where last_seen_at < now() - interval '1 hour';
end;
$$;

revoke all on function public.keep_working(), public.stop_work() from public, anon;
grant execute on function public.keep_working(), public.stop_work() to authenticated;

-- 2. 名前の通報 --------------------------------------------------------------

-- 通報で仮非表示になった名前。同じ名前に戻して解除することはできない
create table private.hidden_nicknames (
  user_id uuid not null references auth.users (id) on delete cascade,
  nickname text not null,
  hidden_at timestamptz not null default now(),
  primary key (user_id, nickname)
);

revoke all on private.hidden_nicknames from public, anon, authenticated;

create or replace function public.report_nickname(p_target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  open_reports integer;
  hidden public.profiles;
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
    where user_id = p_target
    returning * into hidden;

    if hidden.nickname is not null then
      insert into private.hidden_nicknames (user_id, nickname)
      values (p_target, hidden.nickname)
      on conflict do nothing;
    end if;
  end if;
end;
$$;

-- 違う名前に変えたときだけ、仮非表示を解除して通報を数え直す
create or replace function public.set_nickname(p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  clean_name text := private.normalize_nickname(p_name);
  profile public.profiles;
begin
  insert into public.profiles (user_id) values (uid) on conflict (user_id) do nothing;

  select * into profile from public.profiles where user_id = uid for update;
  if profile.nickname = clean_name then
    return to_jsonb(profile) - 'user_id';
  end if;

  if exists (select 1 from private.hidden_nicknames where user_id = uid and nickname = clean_name) then
    raise exception 'nickname_hidden';
  end if;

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

revoke all on all functions in schema private from public;
