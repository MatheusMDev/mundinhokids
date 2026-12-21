-- =====================================================================
-- Mundinho Kids — avisar a equipe quando o LOCAL do evento muda
--
-- Antes, a função propagar_evento só criava o aviso "Evento alterado" quando
-- a data ou o horário mudavam. Trocar só o local não avisava ninguém, embora
-- a tela de preferências prometa "quando a data ou os dados do evento mudarem".
--
-- Agora, quando muda o período e/ou o local, cada pessoa ativa da escala que
-- tem login recebe UM aviso do tipo 'alterado' (nunca dois pela mesma edição):
--   só a data/horário mudou  -> mensagem vazia, como já era (o envio monta
--                                "Evento alterado: <título>")
--   só o local mudou         -> "Local alterado: <novo local> — <título>"
--   data/horário e local     -> "Data e local alterados: <novo local> — <título>"
-- O restante (cancelamento, remarcação da escala, lembretes) continua igual.
--
-- Rode no SQL Editor do Supabase (produção e sandbox). Só troca a função;
-- não mexe em dados nem em tabelas.
-- =====================================================================

create or replace function propagar_evento() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_minutos int := coalesce(nullif(config_texto('lembrete_antecedencia_minutos'), '')::int, 120);
  v_periodo boolean := new.periodo is distinct from old.periodo;
  v_local   boolean := new.local_id is distinct from old.local_id;
  v_nome    text;
begin
  if new.situacao = 'cancelado' and old.situacao <> 'cancelado' then
    -- libera equipe, personagens, fantasias e veículo (o registro fica no histórico)
    update evento_escala    set ativo = false where evento_id = new.id and ativo;
    update reservas_veiculo set ativo = false where evento_id = new.id and ativo;

  elsif v_periodo or v_local then
    if v_periodo then
      -- a nova data passa pelas mesmas travas de conflito
      update evento_escala set periodo = new.periodo where evento_id = new.id and ativo;

      update notificacoes
         set agendada_para = new.inicio - make_interval(mins => v_minutos)
       where evento_id = new.id and tipo = 'lembrete' and enviada_em is null;
    end if;

    select nome into v_nome from locais where id = new.local_id;

    insert into notificacoes (usuario_id, evento_id, tipo, mensagem)
    select p.usuario_id, new.id, 'alterado',
           case
             when v_periodo and v_local then 'Data e local alterados: ' || v_nome || ' — ' || new.titulo
             when v_local               then 'Local alterado: ' || v_nome || ' — ' || new.titulo
             else null
           end
    from evento_escala e
    join profissionais p on p.id = e.profissional_id
    where e.evento_id = new.id and e.ativo and p.usuario_id is not null;
  end if;

  return null;
end;
$$;
