-- C4：キャンプの全員の薪で育つ共通の火（W-19、W-20）

create table public.camp_daily_stats (
  camp_id uuid not null references public.camps (id) on delete cascade,
  date date not null,
  wood_count integer not null default 0 check (wood_count >= 0),
  visitor_count integer not null default 0 check (visitor_count >= 0),
  primary key (camp_id, date)
);

-- 同じ人を二重に数えないための記録。過去の日付の行は定期的に削除する
create table public.camp_daily_visits (
  camp_id uuid not null references public.camps (id) on delete cascade,
  date date not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (camp_id, date, user_id)
);

alter table public.camp_daily_stats enable row level security;
alter table public.camp_daily_visits enable row level security;
revoke all on public.camp_daily_stats, public.camp_daily_visits from anon, authenticated;

-- 共通の火の日付は、全員で揃えるため日本時間の午前4時で区切る
create function private.camp_date_at(p_at timestamptz) returns date
language sql stable set search_path = '' as $$
  select private.app_date_at(p_at, 'Asia/Tokyo', 4);
$$;

create function private.camp_fire_state(p_wood integer, p_visitors integer) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_wood <= 0 then 'ember'
    when p_wood < greatest(p_visitors, 1) then 'weak'
    when p_wood < greatest(p_visitors, 1) * 2 then 'normal'
    else 'strong'
  end;
$$;

create function private.camp_of(p_user uuid) returns uuid
language sql stable set search_path = '' as $$
  select camp_id from public.camp_members where user_id = p_user;
$$;

-- 今日来た人として数える。すでに数えていれば何もしない
create function private.record_visit(p_user uuid, p_camp uuid, p_date date) returns void
language plpgsql set search_path = '' as $$
declare
  inserted integer;
begin
  insert into public.camp_daily_visits (camp_id, date, user_id)
  values (p_camp, p_date, p_user)
  on conflict do nothing;
  get diagnostics inserted = row_count;

  insert into public.camp_daily_stats (camp_id, date, visitor_count)
  values (p_camp, p_date, inserted)
  on conflict (camp_id, date) do update
  set visitor_count = public.camp_daily_stats.visitor_count + excluded.visitor_count;
end;
$$;

create function public.start_work() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
begin
  perform private.record_visit(uid, private.camp_of(uid), private.camp_date_at(now()));
end;
$$;

create function public.get_camp_state() returns jsonb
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
        'nickname', case when p.nickname_hidden_at is null then p.nickname end
      ))
      from public.camp_members m
      left join public.profiles p on p.user_id = m.user_id
      where m.camp_id = camp and m.left_at is null
    ), '[]'::jsonb)
  );
end;
$$;

-- 完了：個人の記録に加えて共通の火を育て、演出には共通の火の変化を返す
create or replace function public.complete_task(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  camp uuid := private.camp_of(uid);
  today date := private.camp_date_at(now());
  task public.tasks;
  before_stats public.camp_daily_stats;
  after_stats public.camp_daily_stats;
begin
  select * into task from public.tasks where id = p_id and user_id = uid for update;
  if not found then
    raise exception 'task_not_found';
  end if;
  if task.status = 'done' then
    return null;
  end if;

  update public.tasks
  set status = 'done', completed_at = now(), updated_at = now()
  where id = p_id;

  perform private.apply_heat(uid, task.assigned_date, task.weight, 1);

  select * into before_stats from public.camp_daily_stats where camp_id = camp and date = today;
  perform private.record_visit(uid, camp, today);

  update public.camp_daily_stats
  set wood_count = wood_count + 1
  where camp_id = camp and date = today
  returning * into after_stats;

  return jsonb_build_object(
    'task_id', task.id,
    'previous_fire_state', private.camp_fire_state(coalesce(before_stats.wood_count, 0), coalesce(before_stats.visitor_count, 0)),
    'next_fire_state', private.camp_fire_state(after_stats.wood_count, after_stats.visitor_count),
    'relit', coalesce(before_stats.wood_count, 0) = 0
  );
end;
$$;

-- 取り消し：完了したのがキャンプの今日なら、合計からも引く。来た人の数は変えない
create or replace function public.undo_completion(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  task public.tasks;
begin
  select * into task from public.tasks where id = p_id and user_id = uid for update;
  if not found then
    raise exception 'task_not_found';
  end if;
  if task.status = 'pending' then
    return;
  end if;

  update public.tasks
  set status = 'pending', completed_at = null, updated_at = now()
  where id = p_id;

  perform private.apply_heat(uid, task.assigned_date, -task.weight, -1);

  update public.camp_daily_stats
  set wood_count = greatest(0, wood_count - 1)
  where camp_id = private.camp_of(uid)
    and date = private.camp_date_at(task.completed_at)
    and task.completed_at is not null;
end;
$$;

revoke all on all functions in schema private from public;

revoke all on function public.start_work(), public.get_camp_state() from public, anon;
grant execute on function public.start_work(), public.get_camp_state() to authenticated;
