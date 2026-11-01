-- C7：招待リンク。トークンは平文で保存せず、ハッシュだけを保存する

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  camp_id uuid not null references public.camps (id) on delete cascade,
  max_uses integer not null check (max_uses > 0),
  used_count integer not null default 0 check (used_count >= 0),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;

create function private.hash_invite_token(p_token text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

-- 運営者が SQL Editor で呼ぶ。戻り値のトークンは、この時しか分からない
create function private.create_invite(p_max_uses integer default 1, p_days integer default 7)
returns text
language plpgsql set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into public.invites (token_hash, camp_id, max_uses, expires_at)
  select private.hash_invite_token(token), id, p_max_uses, now() + make_interval(days => p_days)
  from public.camps
  order by created_at
  limit 1;
  return token;
end;
$$;

create function public.redeem_invite(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  membership public.camp_members;
  invite public.invites;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into membership from public.camp_members where user_id = uid;
  if found then
    -- すでにメンバーなら招待を消費しない。退会の取り消しは別の手続きで行う
    if membership.left_at is not null then
      raise exception 'already_left';
    end if;
    return;
  end if;

  select * into invite from public.invites
  where token_hash = private.hash_invite_token(p_token)
    and revoked_at is null
    and expires_at > now()
    and used_count < max_uses
  for update;

  -- 無効の理由は区別せずに返す
  if not found then
    raise exception 'invalid_invite';
  end if;

  update public.invites set used_count = used_count + 1 where id = invite.id;
  insert into public.camp_members (user_id, camp_id) values (uid, invite.camp_id);
end;
$$;

-- 招待のないまま7日たったアカウントも削除する。新規登録を開けるので、放置された行を残さない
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
end;
$$;

revoke all on all functions in schema private from public;

revoke all on function public.redeem_invite(text) from public, anon;
grant execute on function public.redeem_invite(text) to authenticated;
