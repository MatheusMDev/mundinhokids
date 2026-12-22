-- A Direção e a Gerência podem excluir um contratante. Quem tem evento não sai:
-- a referência de eventos.contratante_id recusa, para preservar o histórico.
-- A nota interna (contratantes_notas) é apagada junto.

create policy cont_excluir on contratantes for delete to authenticated using (eh_gestao());
