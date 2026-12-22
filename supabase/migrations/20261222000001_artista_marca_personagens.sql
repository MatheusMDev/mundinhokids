-- O artista marca, em "Minha conta", os personagens que faz. Vale na hora.
-- Só mexe nos próprios vínculos; a operação continua com as regras pp_criar e pp_remover.

create policy pp_criar_proprio on profissional_personagens for insert to authenticated
  with check (
    profissional_id = meu_profissional_id()
    and exists (select 1 from profissionais p where p.id = profissional_id and 'artista' = any (p.funcoes::text[]))
    and exists (select 1 from personagens pe where pe.id = personagem_id and pe.ativo)
  );

create policy pp_remover_proprio on profissional_personagens for delete to authenticated
  using (profissional_id = meu_profissional_id());
