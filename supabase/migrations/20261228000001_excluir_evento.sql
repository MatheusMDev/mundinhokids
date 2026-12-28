-- A Direção e a Gerência podem excluir um evento cadastrado por engano (ex.: duplicado).
-- Quem tem dinheiro, vídeo, conferência ou equipe não sai: para esses existe o cancelamento.
-- A tabela continua sem permissão de delete; a exclusão só acontece por esta função.

create function excluir_evento(p_evento_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_evento eventos%rowtype;
begin
  if not coalesce(eh_gestao(), false) then
    raise exception 'Só a Direção e a Gerência excluem eventos.';
  end if;

  select * into v_evento from eventos where id = p_evento_id for update;
  if not found then
    raise exception 'Este evento não existe mais. Atualize a página.';
  end if;

  if v_evento.situacao = 'realizado' then
    raise exception 'Um evento realizado não pode ser excluído.';
  end if;
  if exists (select 1 from recebimentos where evento_id = p_evento_id)
     or exists (select 1 from pagamentos_profissionais where evento_id = p_evento_id and situacao = 'pago')
     or exists (select 1 from despesas where evento_id = p_evento_id)
     or exists (select 1 from multas_cancelamento where evento_id = p_evento_id) then
    raise exception 'Este evento tem dinheiro lançado (recebimento, pagamento, despesa ou multa). Use o cancelamento.';
  end if;
  if exists (select 1 from videos_eventos where evento_id = p_evento_id)
     or exists (select 1 from conferencias_fantasia where evento_id = p_evento_id) then
    raise exception 'Este evento tem vídeo ou conferência de fantasia. Use o cancelamento.';
  end if;
  if exists (select 1 from evento_escala where evento_id = p_evento_id and ativo)
     or exists (select 1 from reservas_veiculo where evento_id = p_evento_id and ativo) then
    raise exception 'Tire a equipe e o veículo do evento antes de excluir, ou use o cancelamento.';
  end if;

  -- Avisos de saída ou cancelamento ainda precisam chegar; o texto já está guardado neles
  update notificacoes set evento_id = null
   where evento_id = p_evento_id and tipo in ('removido', 'cancelado') and mensagem is not null;
  delete from notificacoes where evento_id = p_evento_id;

  delete from substituicoes where escala_id in (select id from evento_escala where evento_id = p_evento_id);
  delete from evento_escala where evento_id = p_evento_id;
  delete from reservas_veiculo where evento_id = p_evento_id;
  delete from evento_remarcacoes where evento_id = p_evento_id;
  delete from pagamentos_profissionais where evento_id = p_evento_id;
  delete from evento_financeiro where evento_id = p_evento_id;

  insert into historico (tabela, registro_id, evento_id, acao, antes, depois)
  values ('eventos', p_evento_id, p_evento_id, 'DELETE', to_jsonb(v_evento), to_jsonb(v_evento));

  delete from eventos where id = p_evento_id;
end;
$$;
revoke execute on function excluir_evento(uuid) from public, anon;
grant execute on function excluir_evento(uuid) to authenticated;
