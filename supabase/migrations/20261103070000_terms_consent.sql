-- W-25：参加するときに、同意した規約の版と日時を記録する。退会後の削除で一緒に消える

alter table public.camp_members
  add column terms_version text,
  add column terms_agreed_at timestamptz;

drop function public.redeem_invite(text);

create function public.redeem_invite(p_token text, p_terms_version text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  membership public.camp_members;
  invite public.invites;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  if coalesce(btrim(p_terms_version), '') = '' or char_length(p_terms_version) > 40 then
    raise exception 'terms_not_agreed';
  end if;

  select * into membership from public.camp_members where user_id = uid;
  if found then
    -- すでにメンバーなら招待を消費しない。退会の取り消しは別の手続きで行う
    if membership.left_at is not null then
      raise exception 'already_left';
    end if;
    update public.camp_members
    set terms_version = p_terms_version, terms_agreed_at = now()
    where user_id = uid;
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
  insert into public.camp_members (user_id, camp_id, terms_version, terms_agreed_at)
  values (uid, invite.camp_id, p_terms_version, now());
end;
$$;

revoke all on function public.redeem_invite(text, text) from public, anon;
grant execute on function public.redeem_invite(text, text) to authenticated;
