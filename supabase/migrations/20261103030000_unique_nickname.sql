-- C3 追加：同じニックネームは登録できない。大文字と小文字は同じとみなす
-- 相棒の見た目が全員同じなので、名前で見分けられるようにする

create unique index profiles_nickname_unique_idx on public.profiles (lower(nickname));

create or replace function public.set_nickname(p_name text) returns jsonb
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
exception
  when unique_violation then
    raise exception 'nickname_taken';
end;
$$;
