-- Registro do que acontece nos aparelhos (app aberto do zero, falha na busca, erro na tela),
-- para investigar reclamações de "caiu" ou "recarregou sozinho". Nada do que se digita é guardado.
-- Ninguém lê nem grava pela tabela: o app grava por registrar_app e a consulta é no SQL Editor.

create table registros_app (
  id         bigint generated always as identity primary key,
  usuario_id uuid,
  tipo       text not null,
  detalhe    jsonb not null default '{}',
  aparelho   text,
  em         timestamptz not null default now()
);
alter table registros_app enable row level security;
revoke all on registros_app from anon, authenticated;
create index registros_app_em_idx on registros_app (em);

create function registrar_app(p_tipo text, p_detalhe jsonb, p_aparelho text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return;
  end if;
  -- guarda só os últimos 30 dias
  delete from registros_app where em < now() - interval '30 days';
  insert into registros_app (usuario_id, tipo, detalhe, aparelho)
  values (
    auth.uid(),
    left(p_tipo, 40),
    case when p_detalhe is null or pg_column_size(p_detalhe) > 4000 then '{}'::jsonb else p_detalhe end,
    left(p_aparelho, 300)
  );
end;
$$;
revoke execute on function registrar_app(text, jsonb, text) from public, anon;
grant execute on function registrar_app(text, jsonb, text) to authenticated;
