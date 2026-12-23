-- A Direção e a Gerência podem excluir uma despesa. Se ela veio de uma
-- recorrente, o mês fica anotado para não ser lançado de novo.

create policy desp_excluir on despesas for delete to authenticated using (eh_gestao());

alter table despesas_recorrentes add column meses_excluidos date[] not null default '{}';

create function anotar_mes_excluido() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.recorrente_id is not null then
    update despesas_recorrentes
       set meses_excluidos = array_append(meses_excluidos, old.competencia)
     where id = old.recorrente_id;
  end if;
  return old;
end;
$$;
revoke execute on function anotar_mes_excluido() from public, anon, authenticated;

create trigger despesa_anotar_mes_excluido after delete on despesas
  for each row execute function anotar_mes_excluido();

create or replace function gerar_despesas_recorrentes() returns integer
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
     and not (m::date = any (r.meses_excluidos))
     and least(m::date + (r.dia - 1), (m + interval '1 month')::date - 1) <= v_hoje
      on conflict (recorrente_id, competencia) where recorrente_id is not null do nothing;

  get diagnostics v_total = row_count;
  return v_total;
end;
$$;
