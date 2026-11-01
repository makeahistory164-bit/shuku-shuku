-- C2：キャンプとメンバーを追加し、全ての関数をメンバー限定にする
-- この時点で既に登録されている利用者（運営者）を最初のメンバーにする

create table public.camps (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 30),
  created_at timestamptz not null default now()
);

create table public.camp_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  camp_id uuid not null references public.camps (id) on delete restrict,
  joined_at timestamptz not null default now(),
  -- 退会を申請した日時。7日後に削除する（W-15）
  left_at timestamptz
);

create index camp_members_camp_idx on public.camp_members (camp_id);

alter table public.profiles
  add column nickname text check (char_length(nickname) between 1 and 12),
  add column nickname_hidden_at timestamptz;

-- 権限 ----------------------------------------------------------------------

alter table public.camps enable row level security;
alter table public.camp_members enable row level security;

revoke all on public.camps, public.camp_members from anon, authenticated;
grant select on public.camps, public.camp_members to authenticated;

create policy "本人の行だけ読める" on public.camp_members
  for select to authenticated using (user_id = (select auth.uid()));

create policy "所属するキャンプだけ読める" on public.camps
  for select to authenticated using (
    exists (
      select 1 from public.camp_members m
      where m.camp_id = camps.id and m.user_id = (select auth.uid()) and m.left_at is null
    )
  );

-- 全ての公開関数が最初に呼ぶ private.require_user を、メンバーの確認つきに置き換える
create or replace function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if not exists (
    select 1 from public.camp_members where user_id = uid and left_at is null
  ) then
    raise exception 'not_a_member';
  end if;
  return uid;
end;
$$;

revoke all on function private.require_user() from public;

-- Presence と Broadcast：所属キャンプのチャンネルだけ許可する
drop policy "presence probe: listen" on realtime.messages;
drop policy "presence probe: publish" on realtime.messages;

create policy "camp members can listen" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension in ('presence', 'broadcast')
    and exists (
      select 1 from public.camp_members m
      where m.user_id = (select auth.uid())
        and m.left_at is null
        and 'camp:' || m.camp_id::text = (select realtime.topic())
    )
  );

create policy "camp members can publish" on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension in ('presence', 'broadcast')
    and exists (
      select 1 from public.camp_members m
      where m.user_id = (select auth.uid())
        and m.left_at is null
        and 'camp:' || m.camp_id::text = (select realtime.topic())
    )
  );

-- 最初のキャンプと、既存の利用者の登録 --------------------------------------

with camp as (
  insert into public.camps (name) values ('はじまりのキャンプ') returning id
)
insert into public.camp_members (user_id, camp_id)
select users.id, camp.id from auth.users users cross join camp;
