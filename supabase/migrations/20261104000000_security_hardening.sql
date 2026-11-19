-- セキュリティレビューの指摘への対応
-- 1. 「元に戻す」は、実際に消した薪だけを、消したときの内容のまま戻す
-- 2. キャンプの更新通知はサーバーから送り、メンバーは Broadcast を送れないようにする

-- 1. 削除した薪の控え --------------------------------------------------------

-- 利用者からは直接読めない。戻せる時間を過ぎた控えは削除のたびに片付ける
create table private.deleted_tasks (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  task jsonb not null,
  deleted_at timestamptz not null default now()
);

create index deleted_tasks_user_idx on private.deleted_tasks (user_id, deleted_at);

revoke all on private.deleted_tasks from public, anon, authenticated;

create or replace function public.delete_task(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  removed public.tasks;
begin
  delete from public.tasks where id = p_id and user_id = uid returning * into removed;
  if not found then
    raise exception 'task_not_found';
  end if;

  delete from private.deleted_tasks
  where user_id = uid and deleted_at < now() - interval '10 minutes';

  insert into private.deleted_tasks (id, user_id, task)
  values (removed.id, uid, to_jsonb(removed))
  on conflict (id) do update set task = excluded.task, deleted_at = now();
end;
$$;

-- 以前の、内容を呼び出し側が指定する版は削除する
drop function public.restore_task(uuid, text, integer, text, date, timestamptz, integer, timestamptz);

-- 本人が10分以内に消した薪だけを、消したときの内容のまま戻す。火力と共通の火は変えない
create function public.restore_task(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  today date := private.current_date_for(uid);
  saved private.deleted_tasks;
  original public.tasks;
  restored public.tasks;
begin
  perform 1 from public.profiles where user_id = uid for update;

  select * into saved from private.deleted_tasks
  where id = p_id and user_id = uid and deleted_at >= now() - interval '10 minutes'
  for update;
  if not found then
    raise exception 'task_not_found';
  end if;

  original := jsonb_populate_record(null::public.tasks, saved.task);

  if original.assigned_date = today and (
    select count(*) from public.tasks where user_id = uid and assigned_date = today
  ) >= 20 then
    raise exception 'task_limit';
  end if;

  if original.status = 'pending' and (
    select count(*) from public.tasks where user_id = uid and status = 'pending'
  ) >= 5 then
    raise exception 'pending_limit';
  end if;

  insert into public.tasks (
    id, user_id, title, weight, status, assigned_date, completed_at, sort_order, created_at
  ) values (
    original.id, uid, original.title, original.weight, original.status, original.assigned_date,
    original.completed_at, original.sort_order, original.created_at
  )
  returning * into restored;

  delete from private.deleted_tasks where id = p_id;

  return to_jsonb(restored) - 'user_id';
end;
$$;

revoke all on function public.restore_task(uuid) from public, anon;
grant execute on function public.restore_task(uuid) to authenticated;

-- 2. キャンプの更新通知 ------------------------------------------------------

-- メンバーが送れるのは Presence だけにする。受け取りは今まで通り Presence と Broadcast
drop policy "camp members can publish" on realtime.messages;

create policy "camp members can publish" on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension = 'presence'
    and exists (
      select 1 from public.camp_members m
      where m.user_id = (select auth.uid())
        and m.left_at is null
        and 'camp:' || m.camp_id::text = (select realtime.topic())
    )
  );

-- 通知に失敗しても、元の操作は失敗させない
create function private.notify_camp(p_camp uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_camp is null then
    return;
  end if;
  perform realtime.send('{}'::jsonb, 'camp-updated', 'camp:' || p_camp::text, true);
exception when others then
  raise warning 'notify_camp failed: %', sqlerrm;
end;
$$;

-- 共通の火（薪の数・来た人の数）が変わったとき
create function private.on_camp_stats_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify_camp(new.camp_id);
  return null;
end;
$$;

create trigger camp_daily_stats_notify
  after insert or update on public.camp_daily_stats
  for each row execute function private.on_camp_stats_changed();

-- メンバーが加わった・退会した・戻ったとき
create function private.on_camp_member_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.notify_camp(old.camp_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.camp_id <> old.camp_id) then
    perform private.notify_camp(new.camp_id);
  end if;
  return null;
end;
$$;

create trigger camp_members_notify
  after insert or update or delete on public.camp_members
  for each row execute function private.on_camp_member_changed();

-- 表示名が変わった・非表示になったとき
create function private.on_nickname_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify_camp(private.camp_of(new.user_id));
  return null;
end;
$$;

create trigger profiles_nickname_notify
  after update of nickname, nickname_hidden_at on public.profiles
  for each row
  when (old.nickname is distinct from new.nickname
        or old.nickname_hidden_at is distinct from new.nickname_hidden_at)
  execute function private.on_nickname_changed();

revoke all on all functions in schema private from public;
