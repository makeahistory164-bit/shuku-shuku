-- C3：ニックネームの登録。禁止語はサーバーで確認する

create table private.banned_nickname_words (word text primary key);

-- 運営者のなりすましと、明らかに不適切な語の最低限の一覧。運用しながら増やす
insert into private.banned_nickname_words (word) values
  ('admin'), ('administrator'), ('運営'), ('管理者'), ('公式'), ('shukushuku'),
  ('死ね'), ('殺す'), ('fuck'), ('shit'), ('sex'), ('セックス'), ('ちんこ'), ('まんこ');

create function private.normalize_nickname(p_name text) returns text
language plpgsql stable set search_path = '' as $$
declare
  cleaned text := regexp_replace(btrim(normalize(coalesce(p_name, ''), NFKC)), '\s+', ' ', 'g');
  compact text := lower(replace(cleaned, ' ', ''));
begin
  if char_length(cleaned) not between 1 and 12 or cleaned ~ '[[:cntrl:]]' then
    raise exception 'invalid_nickname';
  end if;
  if exists (
    select 1 from private.banned_nickname_words w where position(lower(w.word) in compact) > 0
  ) then
    raise exception 'banned_nickname';
  end if;
  return cleaned;
end;
$$;

revoke all on all functions in schema private from public;
revoke all on private.banned_nickname_words from public;

create function public.set_nickname(p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  clean_name text := private.normalize_nickname(p_name);
  profile public.profiles;
begin
  insert into public.profiles (user_id) values (uid) on conflict (user_id) do nothing;

  -- 登録し直すと仮非表示は解除される。問題があれば再度通報される
  update public.profiles
  set nickname = clean_name, nickname_hidden_at = null, updated_at = now()
  where user_id = uid
  returning * into profile;

  return to_jsonb(profile) - 'user_id';
end;
$$;

revoke all on function public.set_nickname(text) from public, anon;
grant execute on function public.set_nickname(text) to authenticated;
