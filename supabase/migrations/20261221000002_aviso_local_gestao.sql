-- =====================================================================
-- Mundinho Kids — a Direção e a Gerência também são avisadas quando o
-- LOCAL de um evento muda
--
-- O aviso "Evento alterado" (migração 20261221000001) vai para quem está na
-- escala. Quem gere o sistema não está na escala, então só recebia aviso de
-- cancelamento e de remarcação. Agora recebe também a troca de local, no
-- mesmo tipo "Mudanças em eventos" (evento_gestao):
--   "Local alterado: <novo local> — <título>"
-- Cancelamento e remarcação continuam como antes.
--
-- Rode no SQL Editor do Supabase (produção e sandbox). Só troca a função e o
-- gatilho; não mexe em dados.
-- =====================================================================

create or replace function notificar_evento_gestao() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_local text;
begin
  if new.situacao = 'cancelado' and old.situacao <> 'cancelado' then
    perform notificar_gestao('evento_gestao', new.id, 'Evento cancelado: ' || new.titulo);
  else
    if new.periodo is distinct from old.periodo then
      perform notificar_gestao('evento_gestao', new.id, 'Evento remarcado: ' || new.titulo);
    end if;
    if new.local_id is distinct from old.local_id then
      select nome into v_local from locais where id = new.local_id;
      perform notificar_gestao('evento_gestao', new.id, 'Local alterado: ' || v_local || ' — ' || new.titulo);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists evento_notificar_gestao on eventos;
create trigger evento_notificar_gestao after update of situacao, inicio, fim, local_id on eventos
  for each row execute function notificar_evento_gestao();
