-- 相棒もプロフィールと一緒に保存し、削除する
alter table public.profiles add column buddy_kind text not null default 'fox'
  check (buddy_kind in ('fox', 'bear', 'owl'));

create function public.set_buddy_kind(p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  profile public.profiles;
begin
  if p_kind is null or p_kind not in ('fox', 'bear', 'owl') then
    raise exception 'invalid_buddy_kind';
  end if;
  insert into public.profiles (user_id) values (uid) on conflict (user_id) do nothing;
  update public.profiles set buddy_kind = p_kind, updated_at = now()
  where user_id = uid returning * into profile;
  return to_jsonb(profile) - 'user_id';
end;
$$;
revoke all on function public.set_buddy_kind(text) from public, anon;
grant execute on function public.set_buddy_kind(text) to authenticated;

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
    ), '[]'::jsonb)
  );
end;
$$;

