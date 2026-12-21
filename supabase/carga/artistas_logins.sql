-- =====================================================================
-- Mundinho Kids — logins dos artistas com UMA SENHA PADRÃO
--
-- Gerado por scripts/carga/gerar-artistas-personagens.mjs. Rode DEPOIS de
-- supabase/carga/artistas_personagens.sql (que cadastra os artistas).
--
-- A senha padrão é "mundinhokids" (definida logo abaixo, em senha_padrao). Cada artista
-- é obrigado a trocá-la no primeiro acesso.
--
-- O que faz (pode rodar de novo, não mexe em quem já tem login):
--   1. Cria o login (Supabase Auth, já confirmado) de cada artista que tem e-mail
--      e ainda não tem login, com perfil "artista", ligado ao seu cadastro de profissional.
--   2. Cada um é obrigado a trocar a senha no primeiro acesso ("Falta trocar a senha").
--   Quem já tem login (mesmo e-mail) não é alterado: nem senha, nem perfil.
--   Nenhum e-mail é enviado. Sem e-mail na planilha (sem login): Ismael Neto.
-- Tudo roda em UM bloco (do $carga$ ... end $carga$): se algo falhar, nada é gravado.
-- Rode o arquivo inteiro de uma vez.
-- =====================================================================

do $carga$
declare faltam text;
begin

create temp table senha_padrao on commit drop as select 'mundinhokids'::text as valor;

if length((select valor from senha_padrao)) < 8 then
  raise exception 'A senha padrão precisa ter pelo menos 8 caracteres.';
end if;

create temp table _logins (email text, nome text) on commit drop;
insert into _logins (email, nome) values
  ('anabeazoliveira@gmail.com', 'Ana Beatriz de Oliveira Reis'),
  ('analigia.travessia@gmail.com', 'Ana Lígia dos Santos Souza'),
  ('alcamargopereira@gmail.com', 'Ana Luisa Camargo Pereira (Lira)'),
  ('chrislanny1501@gmail.com', 'Chrisllanny Junichel Waracao Medina'),
  ('duanygroto@gmail.com', 'Duany Karina Groto da Silva'),
  ('erick27157@gmail.com', 'Erick Said Medina Pinto'),
  ('franciele.renataa21@gmail.com', 'Franciele Renata Silva dos Santos'),
  ('giihsantosdasilva@gmail.com', 'Geovanna Santos da Silva'),
  ('geovanasouzatrindade2@gmail.com', 'Geovana Souza Trindade'),
  ('giminghetti96@gmail.com', 'Giovana Minghetti Machado'),
  ('gioortizn@outlook.com', 'Giovana Ortiz'),
  ('gilberto.teixeiradesouzajunior@gmail.com', 'Gilberto Teixeira Junior'),
  ('bela.m.distaci.imd@gmail.com', 'Isabela Distaci'),
  ('mulinariisabella@gmail.com', 'Isabella Mulinari'),
  ('17991985301isa@gmail.com', 'Isadora Lauane Ribeiro de Almeida'),
  ('zapparoliisa@gmail.com', 'Isadora Silva Zapparoli'),
  ('igor.camargomen@hotmail.com', 'Igor Camargo Mendonça'),
  ('joaovitortavares00@gmail.com', 'João Vitor Tavares Gomes'),
  ('kamiladutra83@gmail.com', 'Kamila Fernandes Dutra da Silva'),
  ('liviacferreira12@gmail.com', 'Livia Camila Ferreira'),
  ('lahramos23@gmail.com', 'Laís Ramos Vico'),
  ('marcelojuninhoads@gmail.com', 'Marcelo Silva Junior'),
  ('dudafernandessouza2004@gmail.com', 'Maria Eduarda Fernandes'),
  ('fernandasantosrodrigues0101@gmail.com', 'Maria Fernanda Santos'),
  ('mariaule12@gmail.com', 'Maria Eduarda Costa Ule'),
  ('marinogcarv@gmail.com', 'Mariana Nogueira de Carvalho'),
  ('marianabatista20011@gmail.com', 'Mariana Batista'),
  ('matheus2013_nader@hotmail.com', 'Matheus Nader Constâncio'),
  ('maurosouzasantos18@gmail.com', 'Mauro Souza Santos'),
  ('myrellacristinadecarvalho12@gmail.com', 'Myrella Critina de Carvalho Hortencio Rocha'),
  ('murillotrindade24@gmail.com', 'Murillo Souza Trindade'),
  ('ns_borges@hotmail.com', 'Natália Scarpelli Borges'),
  ('pauloneto113@gmail.com', 'Paulo Roberto Corrêa do Valle Neto'),
  ('gabriela24.stefanini@gmail.com', 'Raphaela Stefanini'),
  ('renanbernardis@gmail.com', 'Renan Bernardis Ferreira'),
  ('wesleyandrade638@gmail.com', 'Wesley Deivid Andrade');

-- Só entra quem já foi cadastrado como profissional (rode antes a carga de artistas)
select string_agg(l.email, ', ') into faltam from _logins l
where not exists (select 1 from profissionais p where lower(p.email) = lower(l.email));
if faltam is not null then
  raise exception 'Estes e-mails não estão em Profissionais (rode antes artistas_personagens.sql): %', faltam;
end if;

-- 1) Logins novos no Supabase Auth
create temp table _novos on commit drop as
with criados as (
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change, email_change_token_new)
  select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', lower(l.email),
         extensions.crypt((select valor from senha_padrao), extensions.gen_salt('bf')), now(),
         '{"provider":"email","providers":["email"]}'::jsonb,
         jsonb_build_object('nome', l.nome, 'trocar_senha', true), now(), now(), '', '', '', ''
  from _logins l
  where not exists (select 1 from auth.users u where lower(u.email) = lower(l.email))
  returning id, email
)
select * from criados;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), n.id, n.id::text,
       jsonb_build_object('sub', n.id::text, 'email', n.email, 'email_verified', true),
       'email', now(), now(), now()
from _novos n;

-- 2) Perfil de acesso "artista" e ligação com o cadastro do profissional
insert into usuarios (id, nome, email, perfil)
select n.id, l.nome, n.email, 'artista'
from _novos n join _logins l on lower(l.email) = n.email;

update profissionais p
   set usuario_id = n.id
  from _novos n
 where lower(p.email) = n.email and p.usuario_id is null;

end $carga$;

-- Conferência: artistas da lista que agora têm login ligado ao cadastro
select count(*) as artistas_com_login
from profissionais p
where lower(p.email) in ('anabeazoliveira@gmail.com', 'analigia.travessia@gmail.com', 'alcamargopereira@gmail.com', 'chrislanny1501@gmail.com', 'duanygroto@gmail.com', 'erick27157@gmail.com', 'franciele.renataa21@gmail.com', 'giihsantosdasilva@gmail.com', 'geovanasouzatrindade2@gmail.com', 'giminghetti96@gmail.com', 'gioortizn@outlook.com', 'gilberto.teixeiradesouzajunior@gmail.com', 'bela.m.distaci.imd@gmail.com', 'mulinariisabella@gmail.com', '17991985301isa@gmail.com', 'zapparoliisa@gmail.com', 'igor.camargomen@hotmail.com', 'joaovitortavares00@gmail.com', 'kamiladutra83@gmail.com', 'liviacferreira12@gmail.com', 'lahramos23@gmail.com', 'marcelojuninhoads@gmail.com', 'dudafernandessouza2004@gmail.com', 'fernandasantosrodrigues0101@gmail.com', 'mariaule12@gmail.com', 'marinogcarv@gmail.com', 'marianabatista20011@gmail.com', 'matheus2013_nader@hotmail.com', 'maurosouzasantos18@gmail.com', 'myrellacristinadecarvalho12@gmail.com', 'murillotrindade24@gmail.com', 'ns_borges@hotmail.com', 'pauloneto113@gmail.com', 'gabriela24.stefanini@gmail.com', 'renanbernardis@gmail.com', 'wesleyandrade638@gmail.com') and p.usuario_id is not null;
