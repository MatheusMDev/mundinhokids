-- Despesas que se repetem todo mês (salários, aluguel). Cada mês vira uma
-- despesa geral comum, então totais e exportação continuam iguais.
-- Só Direção e Gerência veem as recorrentes e o que elas geram: são salários.

create table despesas_recorrentes (
  id         uuid primary key default gen_random_uuid(),
  descricao  text not null check (btrim(descricao) <> ''),
  valor      numeric(10, 2) not null check (valor > 0),
  dia        integer not null check (dia between 1 and 31),
  inicio     date not null check (extract(day from inicio) = 1),
  ativa      boolean not null default true,
  criado_por uuid references usuarios (id) default auth.uid(),
  criado_em  timestamptz not null default now()
);

alter table despesas_recorrentes enable row level security;
create policy rec_desp_gestao on despesas_recorrentes for all to authenticated
  using (eh_gestao()) with check (eh_gestao());

alter table despesas
  add column recorrente_id uuid references despesas_recorrentes (id),
  add column competencia date;
create unique index despesas_recorrente_mes_uidx
  on despesas (recorrente_id, competencia) where recorrente_id is not null;

-- Restritivas: valem por cima das permissões que já existem
create policy desp_salarios on despesas as restrictive for select to authenticated
  using (eh_gestao() or recorrente_id is null);
create policy hist_salarios on historico as restrictive for select to authenticated
  using (eh_gestao() or depois ->> 'recorrente_id' is null);

-- Reativar não lança os meses em que ficou pausada
create function retomar_despesa_recorrente() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.ativa and not old.ativa then
    new.inicio := greatest(new.inicio, date_trunc('month', now() at time zone 'America/Sao_Paulo')::date);
  end if;
  return new;
end;
$$;
create trigger despesa_recorrente_retomar before update on despesas_recorrentes
  for each row execute function retomar_despesa_recorrente();

-- Lança o que falta até hoje. Pode ser chamada quantas vezes for preciso.
create function gerar_despesas_recorrentes() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
  v_limite numeric := nullif(config_texto('despesa_aprovacao_acima_de'), '')::numeric;
  v_total  integer;
begin
  if not eh_gestao() then
    raise exception 'Só a Direção e a Gerência lançam despesas recorrentes.';
  end if;

  insert into despesas (tipo, descricao, valor, aprovacao, recorrente_id, competencia)
  select 'extra', r.descricao || ' (' || to_char(m, 'MM/YYYY') || ')', r.valor,
         -- cadastrada pela gestão: não volta para aprovação
         (case when r.valor > v_limite then 'aprovada' else 'nao_requer' end)::situacao_aprovacao,
         r.id, m::date
    from despesas_recorrentes r
   cross join lateral generate_series(r.inicio::timestamp, date_trunc('month', v_hoje::timestamp), interval '1 month') as m
   where r.ativa
     and least(m::date + (r.dia - 1), (m + interval '1 month')::date - 1) <= v_hoje
      on conflict (recorrente_id, competencia) where recorrente_id is not null do nothing;

  get diagnostics v_total = row_count;
  return v_total;
end;
$$;
revoke execute on function gerar_despesas_recorrentes() from public, anon;
grant  execute on function gerar_despesas_recorrentes() to authenticated;
