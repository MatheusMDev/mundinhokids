-- Histórico: registrar só alterações de verdade.
--
-- Antes, qualquer UPDATE que mudasse alguma coluna gerava uma linha, e duas colunas
-- mudam sozinhas:
--   * atualizado_em: o banco carimba a cada salvamento. Salvar o evento sem mexer em nada
--     gerava "Dados do evento atualizados".
--   * periodo: é copiado do evento. Ao remarcar, cada pessoa escalada ganhava uma linha
--     "Escala atualizada" sem nenhuma informação útil.
-- Além disso, ao cancelar um evento todos os escalados e reservas ficam inativos, e o
-- histórico mostrava "Fulano saiu da escala" para cada um. O cancelamento já tem a sua
-- própria linha.

create or replace function registrar_historico() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  -- colunas que o próprio banco preenche: não contam como alteração
  c_automaticas constant text[] := array['atualizado_em', 'periodo'];
  v_antes  jsonb;
  v_depois jsonb;
  v_linha  jsonb;
begin
  if tg_op = 'INSERT' then
    v_depois := to_jsonb(new);
    v_linha  := v_depois;
  else
    v_antes  := to_jsonb(old);
    v_depois := to_jsonb(new);
    v_linha  := v_depois;

    -- nada mudou de verdade
    if (v_antes - c_automaticas) = (v_depois - c_automaticas) then
      return null;
    end if;

    -- escala ou reserva desativada porque o evento foi cancelado
    if tg_table_name in ('evento_escala', 'reservas_veiculo')
       and coalesce((v_antes ->> 'ativo')::boolean, false)
       and not coalesce((v_depois ->> 'ativo')::boolean, true)
       and exists (select 1 from eventos e
                    where e.id = (v_linha ->> 'evento_id')::uuid and e.situacao = 'cancelado') then
      return null;
    end if;
  end if;

  insert into historico (tabela, registro_id, evento_id, acao, financeiro, antes, depois)
  values (
    tg_table_name,
    coalesce(v_linha ->> 'id', v_linha ->> 'evento_id')::uuid,
    case when tg_table_name = 'eventos' then v_linha ->> 'id' else v_linha ->> 'evento_id' end::uuid,
    tg_op,
    coalesce(tg_argv[0], 'false')::boolean,
    v_antes,
    v_depois
  );
  return null;
end;
$$;

-- Quem está (ou esteve) na escala do evento também lê o histórico dele, mas só o que não
-- é financeiro. Direção e Gerência continuam vendo tudo, e a Assistente também, como já era.
-- Valores, recebimentos, pagamentos, despesas e multas têm financeiro = true e ficam fora.
drop policy hist_ler on historico;
create policy hist_ler on historico for select to authenticated
  using (
    eh_gestao()
    or meu_perfil() = 'assistente'
    or (not financeiro and evento_id is not null and participa_do_evento(evento_id))
  );
