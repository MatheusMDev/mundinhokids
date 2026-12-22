-- A Direção e a Gerência podem excluir um buffet ou local. Quem tem evento não sai:
-- a referência de eventos.local_id recusa, para preservar o histórico (dá para desativar).

create policy loc_excluir on locais for delete to authenticated using (eh_gestao());
