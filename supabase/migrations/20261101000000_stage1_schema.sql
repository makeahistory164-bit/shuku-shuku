-- 段階1：自分の焚き火のテーブル、権限、更新用の関数
-- 書き込みは下記の関数だけで行い、テーブルへの直接の書き込みは許可しない

create schema if not exists private;
revoke all on schema private from public;

-- テーブル ------------------------------------------------------------------

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  timezone text not null default 'Asia/Tokyo',
  day_boundary_hour smallint not null default 4 check (day_boundary_hour between 0 and 6),
  volume_ambient real not null default 0.6 check (volume_ambient between 0 and 1),
  volume_sfx real not null default 0.8 check (volume_sfx between 0 and 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  weight smallint not null check (weight between 1 and 3),
  status text not null default 'pending' check (status in ('pending', 'done')),
  assigned_date date not null,
  completed_at timestamptz,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tasks_user_date_idx on public.tasks (user_id, assigned_date, sort_order);
create index tasks_user_status_idx on public.tasks (user_id, status, assigned_date);

create table public.daily_logs (
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  heat smallint not null default 0 check (heat between 0 and 9),
  completed_count smallint not null default 0 check (completed_count >= 0),
  relit boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, date)
);

-- 権限 ----------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.daily_logs enable row level security;

revoke all on public.profiles, public.tasks, public.daily_logs from anon, authenticated;
grant select on public.profiles, public.tasks, public.daily_logs to authenticated;

create policy "本人の行だけ読める" on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy "本人の行だけ読める" on public.tasks
  for select to authenticated using (user_id = (select auth.uid()));
create policy "本人の行だけ読める" on public.daily_logs
  for select to authenticated using (user_id = (select auth.uid()));

-- 内部用の関数 --------------------------------------------------------------

create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  return uid;
end;
$$;

-- 利用者のタイムゾーンで見た時刻から、境界時刻の分だけ戻した日付を「その日」とする
create function private.app_date_at(p_at timestamptz, p_timezone text, p_boundary_hour integer)
returns date
language sql stable set search_path = '' as $$
  select ((p_at at time zone p_timezone) - make_interval(hours => p_boundary_hour))::date;
$$;

create function private.fire_state(p_heat integer) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_heat <= 0 then 'ember'
    when p_heat <= 2 then 'weak'
    when p_heat <= 5 then 'normal'
    else 'strong'
  end;
$$;

create function private.normalize_title(p_title text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  normalized text := regexp_replace(btrim(coalesce(p_title, '')), '\s+', ' ', 'g');
begin
  if char_length(normalized) not between 1 and 60 then
    raise exception 'invalid_title';
  end if;
  return normalized;
end;
$$;

create function private.validate_weight(p_weight integer) returns smallint
language plpgsql immutable set search_path = '' as $$
begin
  if p_weight is null or p_weight not between 1 and 3 then
    raise exception 'invalid_weight';
  end if;
  return p_weight::smallint;
end;
$$;

create function private.current_date_for(p_user uuid) returns date
language plpgsql set search_path = '' as $$
declare
  profile public.profiles;
begin
  insert into public.profiles (user_id) values (p_user) on conflict (user_id) do nothing;
  select * into profile from public.profiles where user_id = p_user;
  return private.app_date_at(now(), profile.timezone, profile.day_boundary_hour);
end;
$$;

-- 過去の未完了の薪を今日へ移す（催促は出さない）
create function private.carry_over(p_user uuid, p_date date) returns void
language sql set search_path = '' as $$
  update public.tasks
  set assigned_date = p_date, updated_at = now()
  where user_id = p_user and status = 'pending' and assigned_date < p_date;
$$;

-- 火力を変更し、変更前後の値を返す
create function private.apply_heat(
  p_user uuid, p_date date, p_heat_delta integer, p_count_delta integer,
  out previous_heat integer, out next_heat integer
)
language plpgsql set search_path = '' as $$
declare
  log public.daily_logs;
begin
  insert into public.daily_logs (user_id, date) values (p_user, p_date)
  on conflict (user_id, date) do nothing;

  select * into log from public.daily_logs
  where user_id = p_user and date = p_date for update;

  previous_heat := log.heat;
  next_heat := least(9, greatest(0, log.heat + p_heat_delta));

  update public.daily_logs
  set heat = next_heat,
      completed_count = greatest(0, log.completed_count + p_count_delta),
      relit = log.relit or (log.heat = 0 and p_heat_delta > 0)
  where user_id = p_user and date = p_date;
end;
$$;

-- 公開する関数 --------------------------------------------------------------

create function public.get_today() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  today date := private.current_date_for(uid);
  log public.daily_logs;
begin
  perform private.carry_over(uid, today);

  insert into public.daily_logs (user_id, date) values (uid, today)
  on conflict (user_id, date) do nothing;
  select * into log from public.daily_logs where user_id = uid and date = today;

  return jsonb_build_object(
    'date', today,
    'heat', log.heat,
    'fire_state', private.fire_state(log.heat),
    'completed_count', log.completed_count,
    'tasks', coalesce((
      select jsonb_agg(to_jsonb(t) - 'user_id' order by t.sort_order, t.created_at)
      from public.tasks t
      where t.user_id = uid and t.assigned_date = today
    ), '[]'::jsonb)
  );
end;
$$;

create function public.create_task(p_title text, p_weight integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  today date := private.current_date_for(uid);
  clean_title text := private.normalize_title(p_title);
  clean_weight smallint := private.validate_weight(p_weight);
  created public.tasks;
begin
  perform private.carry_over(uid, today);

  -- 同時に追加されても上限を超えないよう、利用者単位で順番に処理する
  perform 1 from public.profiles where user_id = uid for update;

  if (select count(*) from public.tasks where user_id = uid and assigned_date = today) >= 3 then
    raise exception 'task_limit';
  end if;

  insert into public.tasks (user_id, title, weight, assigned_date, sort_order)
  values (
    uid, clean_title, clean_weight, today,
    coalesce((select max(sort_order) + 1 from public.tasks
              where user_id = uid and assigned_date = today), 0)
  )
  returning * into created;

  return to_jsonb(created) - 'user_id';
end;
$$;

create function public.update_task(p_id uuid, p_title text, p_weight integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  clean_title text := private.normalize_title(p_title);
  clean_weight smallint := private.validate_weight(p_weight);
  task public.tasks;
begin
  select * into task from public.tasks where id = p_id and user_id = uid for update;
  if not found then
    raise exception 'task_not_found';
  end if;

  if task.status = 'done' and task.weight <> clean_weight then
    perform private.apply_heat(uid, task.assigned_date, clean_weight - task.weight, 0);
  end if;

  update public.tasks
  set title = clean_title, weight = clean_weight, updated_at = now()
  where id = p_id
  returning * into task;

  return to_jsonb(task) - 'user_id';
end;
$$;

-- すでに完了済みなら null を返し、火力は増やさない
create function public.complete_task(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  task public.tasks;
  heat record;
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

  select * into heat from private.apply_heat(uid, task.assigned_date, task.weight, 1);

  return jsonb_build_object(
    'task_id', task.id,
    'weight', task.weight,
    'previous_heat', heat.previous_heat,
    'next_heat', heat.next_heat,
    'previous_fire_state', private.fire_state(heat.previous_heat),
    'next_fire_state', private.fire_state(heat.next_heat),
    'relit', heat.previous_heat = 0 and heat.next_heat > 0
  );
end;
$$;

create function public.undo_completion(p_id uuid) returns void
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
end;
$$;

-- 完了済みの薪を消しても火力は減らさない
create function public.delete_task(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
begin
  delete from public.tasks where id = p_id and user_id = uid;
  if not found then
    raise exception 'task_not_found';
  end if;
end;
$$;

-- 「元に戻す」用。同じ内容で作り直し、火力は変えない
create function public.restore_task(
  p_id uuid, p_title text, p_weight integer, p_status text,
  p_assigned_date date, p_completed_at timestamptz, p_sort_order integer, p_created_at timestamptz
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  today date := private.current_date_for(uid);
  clean_title text := private.normalize_title(p_title);
  clean_weight smallint := private.validate_weight(p_weight);
  restored public.tasks;
begin
  if p_status not in ('pending', 'done') then
    raise exception 'invalid_status';
  end if;
  -- 未来の日付に置くと、上限の確認や繰り越しの対象から外れてしまう
  if p_assigned_date > today then
    raise exception 'invalid_date';
  end if;

  perform 1 from public.profiles where user_id = uid for update;

  if p_assigned_date = today and (
    select count(*) from public.tasks where user_id = uid and assigned_date = today
  ) >= 3 then
    raise exception 'task_limit';
  end if;

  insert into public.tasks (
    id, user_id, title, weight, status, assigned_date, completed_at, sort_order, created_at
  ) values (
    p_id, uid, clean_title, clean_weight, p_status, p_assigned_date,
    case when p_status = 'done' then p_completed_at end, p_sort_order, p_created_at
  )
  returning * into restored;

  return to_jsonb(restored) - 'user_id';
end;
$$;

create function public.update_profile(
  p_timezone text default null,
  p_day_boundary_hour integer default null,
  p_volume_ambient double precision default null,
  p_volume_sfx double precision default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  profile public.profiles;
begin
  if p_timezone is not null
    and not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'invalid_timezone';
  end if;

  insert into public.profiles (user_id) values (uid) on conflict (user_id) do nothing;

  update public.profiles
  set timezone = coalesce(p_timezone, timezone),
      day_boundary_hour = coalesce(p_day_boundary_hour::smallint, day_boundary_hour),
      volume_ambient = coalesce(p_volume_ambient::real, volume_ambient),
      volume_sfx = coalesce(p_volume_sfx::real, volume_sfx),
      updated_at = now()
  where user_id = uid
  returning * into profile;

  return to_jsonb(profile) - 'user_id';
end;
$$;

-- 関数の実行権限 ------------------------------------------------------------

revoke all on all functions in schema private from public;

revoke all on function
  public.get_today(),
  public.create_task(text, integer),
  public.update_task(uuid, text, integer),
  public.complete_task(uuid),
  public.undo_completion(uuid),
  public.delete_task(uuid),
  public.restore_task(uuid, text, integer, text, date, timestamptz, integer, timestamptz),
  public.update_profile(text, integer, double precision, double precision)
from public, anon;

grant execute on function
  public.get_today(),
  public.create_task(text, integer),
  public.update_task(uuid, text, integer),
  public.complete_task(uuid),
  public.undo_completion(uuid),
  public.delete_task(uuid),
  public.restore_task(uuid, text, integer, text, date, timestamptz, integer, timestamptz),
  public.update_profile(text, integer, double precision, double precision)
to authenticated;
