-- "Excluir" uma recorrente tira da lista e para de lançar. A linha fica no banco
-- porque as despesas já lançadas apontam para ela: é esse vínculo que as
-- mantém visíveis só para a Direção e a Gerência.

alter table despesas_recorrentes add column excluida boolean not null default false;
