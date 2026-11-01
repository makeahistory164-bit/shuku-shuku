-- C1 の検証用。ログイン済みの人だけ、検証用チャンネルの Presence を許可する
-- C2 でキャンプのメンバーを確認するポリシーに置き換えて、このポリシーは削除する

create policy "presence probe: listen" on realtime.messages
  for select to authenticated
  using (
    (select realtime.topic()) = 'presence-probe-allowed'
    and realtime.messages.extension in ('presence')
  );

create policy "presence probe: publish" on realtime.messages
  for insert to authenticated
  with check (
    (select realtime.topic()) = 'presence-probe-allowed'
    and realtime.messages.extension in ('presence')
  );
