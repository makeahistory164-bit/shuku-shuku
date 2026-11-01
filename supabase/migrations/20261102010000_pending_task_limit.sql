-- 未完了の薪は5本まで（W-18）。1本終えると次の薪を置ける

create or replace function public.create_task(p_title text, p_weight integer) returns jsonb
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

  if (select count(*) from public.tasks where user_id = uid and assigned_date = today) >= 20 then
    raise exception 'task_limit';
  end if;

  if (select count(*) from public.tasks where user_id = uid and status = 'pending') >= 5 then
    raise exception 'pending_limit';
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

create or replace function public.restore_task(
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
  ) >= 20 then
    raise exception 'task_limit';
  end if;

  if p_status = 'pending' and (
    select count(*) from public.tasks where user_id = uid and status = 'pending'
  ) >= 5 then
    raise exception 'pending_limit';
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
