// Gera supabase/carga/artistas_personagens.sql a partir da planilha "ARTISTAS _ PERSONAGENS.xlsx".
// Uso: node scripts/carga/gerar-artistas-personagens.mjs "<caminho da planilha>"
// Layout da planilha: uma coluna por artista; linha 1 = nome, linha 2 = e-mail, linha 3 em diante = personagens.
import ExcelJS from 'exceljs';
import { writeFileSync } from 'node:fs';

const arquivo = process.argv[2];
if (!arquivo) { console.error('Informe o caminho da planilha.'); process.exit(1); }

const sem = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const texto = (v) => {
  if (v == null) return '';
  if (v.text) v = v.text;
  if (v.richText) v = v.richText.map((t) => t.text).join('');
  return String(v).replace(/[\u2060\u200b\u00a0]/g, ' ').replace(/\s+/g, ' ').trim();
};
const limpa = (s) => s.replace(/^[\s\-*•.]+/, '').replace(/^\d+\.\s*/, '').replace(/^[\s\-*•]+/, '').trim();
const titulo = (s) => s.replace(/\p{L}[\p{L}\p{N}']*/gu, (w, i) => (i === 0 || /^(de|da|do|dos|das|e)$/i.test(w) ? w : w)).replace(/^\p{L}/u, (c) => c.toUpperCase());
const nomeProprio = (s) => s.toLowerCase().replace(/(^|[\s(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
  .replace(/\b(De|Da|Do|Dos|Das|E)\b/g, (m) => m.toLowerCase());

// [padrão sobre o texto sem acento e minúsculo, personagem(ns) padronizado(s)]; a primeira regra que casar vale.
// null = ignorar (a própria artista escreveu que não faz).
const REGRAS = [
  [/nao faco/, null],
  [/^mario e lu?i+g+i$/, ['Mario', 'Luigi']],
  [/^stitch e angel$/, ['Stitch', 'Angel']],
  [/^bluey e bingo$/, ['Bluey', 'Bingo']],
  [/^guerreiras do kpop rumi/, ['Rumi (Guerreiras do K-pop)', 'Zoey (Guerreiras do K-pop)', 'Mira (Guerreiras do K-pop)']],
  [/^(guerreira|guerreiras) do k ?pop$/, 'Guerreiras do K-pop'],
  [/^(rumi|zoey|mira)( |$)/, (m) => `${m[1][0].toUpperCase() + m[1].slice(1)} (Guerreiras do K-pop)`],
  [/^turma da monica monica e magali/, ['Mônica', 'Magali']],
  [/^dancarina turma da monica/, 'Dançarina Turma da Mônica'],
  [/^(monica)$/, 'Mônica'],
  [/^magali$/, 'Magali'],
  [/^cascao$/, 'Cascão'],
  [/^cebolinha$/, 'Cebolinha'],
  [/^fazendinha/, ['Vaquinha', 'Porquinho']],
  [/^fundo do mar (tartaruga|cavalo)/, ['Fundo do Mar', 'Tartaruga', 'Cavalo-Marinho']],
  [/^fundo do mar$/, 'Fundo do Mar'],
  [/^(tartaruga|tartaruga de mar|tartaruga marinha)$/, 'Tartaruga'],
  [/^cavalo marinho|^cavalinho de mar/, 'Cavalo-Marinho'],
  [/^sebastiao$/, 'Sebastião'],
  [/^4 patas pumba$|^pumba$/, 'Pumba'],
  [/^4 patas sven$/, 'Sven'],
  [/^4 patas unicornio|^unicornio|^menina unicornio/, 'Unicórnio'],
  [/^lol/, 'Lol'],
  [/^dancarina lilo/, 'Dançarina Lilo e Stitch'],
  [/^dancarin[oa] ana castela|^dancarina da ana castela/, 'Dançarino(a) Ana Castela'],
  [/^ana castela$/, 'Ana Castela'],
  [/^(ana|ana frozen|anna|anna frozen|anna \(frozen\))$/, 'Anna (Frozen)'],
  [/^aladd?in$/, 'Aladdin'],
  [/^amy( rose)?$/, 'Amy Rose'],
  [/^arara/, 'Arara'],
  [/^ash/, 'Ash Ketchum'],
  [/^astron/, 'Astronauta'],
  [/^aurora$/, 'Aurora'],
  [/^bailarino stich$/, 'Stitch'],
  [/^bailarino /, 'Bailarino'],
  [/^bailarina/, 'Bailarina'],
  [/^(balada|neon|neons|dancarina neon)/, 'Balada Neon'],
  [/^balao|^balonista|^baloeiro/, 'Balonista'],
  [/^barbie/, 'Barbie'],
  [/^batma[nm]$/, 'Batman'],
  [/^(blue|bluey)$/, 'Bluey'],
  [/^bumblebee$|^bubblebee$/, 'Bumblebee'],
  [/^buzz/, 'Buzz Lightyear'],
  [/^(casal biscoito|biscoito)$/, 'Casal Biscoito'],
  [/^(boi|boi \(rodeio\)|boizinho|tourinho)$/, 'Boi'],
  [/^bola (de )?(tenis|futebol|beach tenis)/, (m, t) => 'Bola de ' + ({ 'tenis': 'Tênis', 'futebol': 'Futebol', 'beach tenis': 'Beach Tênis' })[m[2]]],
  [/^(sr bola|senhor bolinha|sra bola)/, 'Casal Bolinha'],
  [/^bola( natal| de natal)?$/, 'Bola'],
  [/^bolofofos?$/, 'Bolofofos'],
  [/^boneca camponesa/, 'Boneca Camponesa'],
  [/^boneca/, 'Boneca'],
  [/^cantor/, 'Cantor'],
  [/^carros$|^mcqueen$/, 'Carros'],
  [/^(casal carrossel|senhor carrossel)$/, 'Casal Carrossel'],
  [/^carteira natal$/, 'Carteira (Natal)'],
  [/^(casal de epoca|epoca|crianca de epoca)$/, 'Época'],
  [/^(casal doce|casal docinho|docinho|senhor docinho|casal docinho menina doce)$/, 'Casal Docinho'],
  [/^(casal espelhado|espelhado)$/, 'Casal Espelhado'],
  [/^casal gold/, 'Casal Gold (Receptivo)'],
  [/^cat noir$/, 'Cat Noir'],
  [/^lady ?bug$|^ladybug$/, 'Ladybug'],
  [/^chapeleiro/, 'Chapeleiro Maluco'],
  [/^chuva de prata$/, 'Chuva de Prata'],
  [/^(porco clown|porquinho \(clown\)|porco|porquinho|porquinho mascote)$/, 'Porquinho'],
  [/^fazendeiro/, 'Fazendeiro'],
  [/^(clown|clowns|clow|palhaco)/, 'Clown'],
  [/^coelh/, 'Coelho da Páscoa'],
  [/^cowboy$/, 'Cowboy'],
  [/^(coringa|curinga)$/, 'Coringa'],
  [/^cupcake/, 'Cupcake'],
  [/^dancarina hello kitty/, 'Dançarina Hello Kitty'],
  [/^dancarina michael/, 'Dançarina Michael Jackson'],
  [/^dancarina$/, 'Dançarina'],
  [/^(dinossauro velociraptor|velociraptors?)$/, 'Velociraptor'],
  [/^domadora de dinossauro/, 'Domadora de Dinossauro'],
  [/^domadora$/, 'Domadora'],
  [/^domador$/, 'Domador'],
  [/^divertidamente raiva|^raiva divertidamente/, 'Raiva (Divertidamente)'],
  [/^(donald|pato|pato donalds?|pato donals|pato donald)$/, 'Pato Donald'],
  [/^duende|^emilio natal/, 'Duende'],
  [/^emilia$/, 'Emília'],
  [/^familia madrigal dolores/, 'Dolores Madrigal'],
  [/^luiza madrigal/, 'Luisa Madrigal'],
  [/^isabela madrigal/, 'Isabela Madrigal'],
  [/^mirabel/, 'Mirabel Madrigal'],
  [/^fada|^fadas/, 'Fada'],
  [/^fera/, 'Fera'],
  [/^gabby/, 'Gabby da Casa Mágica'],
  [/^galinha pintadinha$/, 'Galinha Pintadinha'],
  [/^(gwen|mulher aranha)/, 'Mulher-Aranha'],
  [/^harmonia natal/, 'Harmonia (Natal)'],
  [/^hello kit/, 'Hello Kitty'],
  [/^homem aranha$/, 'Homem-Aranha'],
  [/^homem de ferro$/, 'Homem de Ferro'],
  [/^jessie/, 'Jessie'],
  [/^kristoff/, 'Kristoff'],
  [/^la casa de papel$/, 'La Casa de Papel'],
  [/^(leao|leao mascote|rei leao.*)$/, 'Rei Leão'],
  [/^(mufasa|mufaza)$/, 'Mufasa'],
  [/^luigi/, 'Luigi'],
  [/^(macaca safari|macaquinha|safari macaca)/, 'Macaca Safári'],
  [/^safari leoa$|^leoa$/, 'Leoa'],
  [/^(mario|mario \(humanizado\)|mario mascote)$/, 'Mario'],
  [/^(mamae noel)$/, 'Mamãe Noel'],
  [/^(papai noel|pai natal)$/, 'Papai Noel'],
  [/^marsha$|^marshall$/, 'Marshall'],
  [/^(masha|urso da masha)$/, 'Masha'],
  [/^ursinho rosa$/, 'Ursinho Rosa'],
  [/^mergulhador/, 'Mergulhador'],
  [/^mickeys?$/, 'Mickey'],
  [/^turma do mickey$/, 'Turma do Mickey'],
  [/^minions?$/, 'Minions'],
  [/^minnie/, 'Minnie'],
  [/^mulher ferradura/, 'Mulher Ferradura (Rodeio)'],
  [/^mulher gato$/, 'Mulher-Gato'],
  [/^super girl$/, 'Supergirl'],
  [/^(pateta)$/, 'Pateta'],
  [/^(patrulha canina.*|patrulha|personagens patrulha canina)$/, 'Patrulha Canina'],
  [/^patrulha chese$/, 'Chase'],
  [/^patrulha sky$|^skey$/, 'Skye'],
  [/^patrulia everest$/, 'Everest'],
  [/^rubl?e+$|^rubble$/, 'Rubble'],
  [/^(pepa pig|peppa|peppa pig)$/, 'Peppa Pig'],
  [/^personagens? (vivos de )?rodeio|^personagem rodeio/, 'Personagens de Rodeio'],
  [/^personagens de natal$/, 'Personagens de Natal'],
  [/^pikash?u$|^pikachu$/, 'Pikachu'],
  [/^pisca/, 'Pisca-Pisca (Natal)'],
  [/^pj mask/, 'PJ Masks'],
  [/^(pooh|ursinho pooh|ursinho poih)$/, 'Ursinho Pooh'],
  [/^poppy|^trolls/, 'Poppy (Trolls)'],
  [/^power rangers?$/, 'Power Rangers'],
  [/^(princesa sofia|princesinha sofia)$/, 'Princesa Sofia'],
  [/^principes?$/, 'Príncipe'],
  [/^principe flyn$/, 'Flynn Rider'],
  [/^(rena|reno de natal)$/, 'Rena (Natal)'],
  [/^(soldadinho|soldado)/, 'Soldadinho de Chumbo'],
  [/^(sonic e todos|turma do sonic)/, 'Turma do Sonic'],
  [/^(stitch|stich)$/, 'Stitch'],
  [/^(sr presente|senhor presente.*)$/, 'Sr. Presente (Natal)'],
  [/^(sra presente.*|senhora presente)$/, 'Sra. Presente (Natal)'],
  [/^sr floco$/, 'Sr. Floco (Natal)'],
  [/^sra floco/, 'Sra. Floco (Natal)'],
  [/^(superman|super homem)$/, 'Superman'],
  [/^t rex$/, 'T-Rex'],
  [/^(vaquinha.*)$/, 'Vaquinha'],
  [/^(woody.*)$/, 'Woody'],
  [/^perna de pau pirofagia$/, ['Perna de Pau', 'Pirofagista']],
  [/^perna de pau/, 'Perna de Pau'],
  [/^(ovelhinha.*)$/, 'Ovelhinha'],
  [/^(raiva)$/, 'Raiva (Divertidamente)'],
  [/^(rainha de copas.*)$/, 'Rainha de Copas'],
  [/^(urso)$/, 'Urso'],
  [/^(sereia)$/, 'Sereia'],
  [/^(rapunzel)$/, 'Rapunzel'],
  [/^(bela)$/, 'Bela'],
  [/^(cinderela)$/, 'Cinderela'],
  [/^(chapeuzinho vermelho)$/, 'Chapeuzinho Vermelho'],
  [/^(branca de neve)$/, 'Branca de Neve'],
  [/^(avatar)$/, 'Avatar'],
  [/^(baby shark)$/, 'Baby Shark'],
  [/^(bob esponja)$/, 'Bob Esponja'],
  [/^(bita)$/, 'Bita'],
  [/^(bingo)$/, 'Bingo'],
  [/^(tails)$/, 'Tails'],
  [/^(shadow)$/, 'Shadow'],
  [/^(sonic)$/, 'Sonic'],
  [/^(minecraft)$/, 'Minecraft'],
  [/^(timao)$/, 'Timão'],
  [/^(mickey)$/, 'Mickey'],
  [/^(pluto)$/, 'Pluto'],
  [/^(margarida)$/, 'Margarida'],
  [/^(olaf)$/, 'Olaf'],
  [/^(elsa)$/, 'Elsa'],
  [/^(leitao)$/, 'Leitão'],
  [/^(chase)$/, 'Chase'],
  [/^(everest)$/, 'Everest'],
  [/^(skye)$/, 'Skye'],
  [/^(ryder)$/, 'Ryder'],
  [/^(flash)$/, 'Flash'],
  [/^(angel)$/, 'Angel'],
  [/^jose rapunzel$/, 'José (Rapunzel)'],
  [/^elphaba/, 'Elphaba (Wicked)'],
  [/^ursula$/, 'Úrsula'],
  [/^malevola$/, 'Malévola'],
  [/^merida$/, 'Mérida'],
];

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(arquivo);
const ws = wb.worksheets[0];

const artistas = [];
const naoMapeados = new Map();
const porNome = new Map(); // personagem -> quem faz
for (let c = 1; c <= ws.columnCount; c++) {
  const nome = texto(ws.getCell(1, c).value);
  if (!nome) continue;
  const email = texto(ws.getCell(2, c).value).toLowerCase() || null;
  const lista = new Set();
  for (let r = 3; r <= ws.rowCount; r++) {
    const bruto = limpa(texto(ws.getCell(r, c).value));
    if (!bruto) continue;
    const k = sem(bruto);
    let res;
    let achou = false;
    for (const [re, saida] of REGRAS) {
      const m = k.match(re);
      if (!m) continue;
      achou = true;
      res = typeof saida === 'function' ? saida(m, m[1], m[2]) : saida;
      break;
    }
    if (!achou) {
      res = nomeProprio(bruto.replace(/\s*\(.*$/, '').trim() || bruto);
      naoMapeados.set(bruto, res);
    }
    if (res == null) continue;
    for (const p of [].concat(res)) lista.add(p);
  }
  artistas.push({ nome: nomeProprio(nome), email, personagens: [...lista] });
  for (const p of lista) { if (!porNome.has(p)) porNome.set(p, []); porNome.get(p).push(nome); }
}

const q = (s) => (s == null ? 'null' : "'" + s.replace(/'/g, "''") + "'");
const todos = [...porNome.keys()].sort((a, b) => a.localeCompare(b, 'pt'));

let sql = `-- =====================================================================
-- Mundinho Kids — carga dos artistas e dos personagens que cada um faz
--
-- Gerado de "ARTISTAS _ PERSONAGENS.xlsx" por
--   node scripts/carga/gerar-artistas-personagens.mjs "<planilha>"
-- (não edite à mão: ajuste o gerador e rode de novo).
--
-- O que faz (pode rodar mais de uma vez, não duplica nada):
--   1. Cadastra ${todos.length} personagens que ainda não existem (compara sem diferenciar maiúsculas).
--   2. Cadastra ${artistas.length} artistas (função "artista") que ainda não existem (compara pelo e-mail;
--      sem e-mail, pelo nome). Quem já existe só ganha a função "artista", se não tinha.
--   3. Liga cada artista aos personagens que ele faz (profissional_personagens).
--   4. Cria uma fantasia de identificação "Padrão" (tamanho "Padrão", 1 unidade, disponível) para cada
--      um desses ${todos.length} personagens que ainda não tem essa fantasia. Fantasias que já existem não são alteradas.
-- Não cria logins: usuário e senha continuam sendo feitos pelo site (Usuários e acessos).
-- Tudo roda em UM bloco (do $carga$ ... end $carga$): se algo falhar, nada é gravado.
-- Rode o arquivo inteiro de uma vez. A conferência aparece no resultado final.
-- =====================================================================

do $carga$
begin

-- 1) Personagens
insert into personagens (nome)
select v.nome
from (values
${todos.map((n) => `  (${q(n)})`).join(',\n')}
) as v(nome)
where not exists (select 1 from personagens p where lower(btrim(p.nome)) = lower(v.nome));

-- 2) Artistas
create temp table _artistas (nome text, email text) on commit drop;
insert into _artistas (nome, email) values
${artistas.map((a) => `  (${q(a.nome)}, ${q(a.email)})`).join(',\n')};

insert into profissionais (nome, email, funcoes)
select a.nome, a.email, '{artista}'::funcao_profissional[]
from _artistas a
where not exists (
  select 1 from profissionais p
  where (a.email is not null and lower(p.email) = a.email)
     or (a.email is null and lower(btrim(p.nome)) = lower(a.nome))
);

update profissionais p
set funcoes = array_append(p.funcoes, 'artista'::funcao_profissional)
from _artistas a
where ((a.email is not null and lower(p.email) = a.email)
    or (a.email is null and lower(btrim(p.nome)) = lower(a.nome)))
  and not ('artista'::funcao_profissional = any (p.funcoes));

-- 3) Vínculos artista x personagem
create temp table _vinculos (email text, nome text, personagem text) on commit drop;
insert into _vinculos (email, nome, personagem) values
${artistas.flatMap((a) => a.personagens.map((p) => `  (${q(a.email)}, ${q(a.nome)}, ${q(p)})`)).join(',\n')};

insert into profissional_personagens (profissional_id, personagem_id)
select distinct p.id, pe.id
from _vinculos v
join profissionais p
  on (v.email is not null and lower(p.email) = v.email)
  or (v.email is null and lower(btrim(p.nome)) = lower(v.nome))
join personagens pe on lower(btrim(pe.nome)) = lower(v.personagem)
on conflict do nothing;

-- 4) Fantasia padrão de cada personagem da lista
insert into fantasias (personagem_id, identificacao, tamanho)
select pe.id, 'Padrão', 'Padrão'
from personagens pe
where lower(btrim(pe.nome)) in (select lower(personagem) from _vinculos)
  and not exists (
    select 1 from fantasias f
    where f.personagem_id = pe.id and lower(f.identificacao) = 'padrão'
  );

end $carga$;

-- Conferência: um artista por linha, com quantos personagens tem
select p.nome, p.email, count(pp.personagem_id) as personagens
from profissionais p
left join profissional_personagens pp on pp.profissional_id = p.id
where lower(p.email) in (${artistas.filter((a) => a.email).map((a) => q(a.email)).join(', ')})
   or lower(btrim(p.nome)) in (${artistas.filter((a) => !a.email).map((a) => q(a.nome.toLowerCase())).join(', ') || "''"})
group by p.id, p.nome, p.email
order by p.nome;
`;
writeFileSync(new URL('../../supabase/carga/artistas_personagens.sql', import.meta.url), sql);


// ---- Logins com senha padrão (arquivo separado, para a senha nunca ir junto do cadastro) ----
const comEmail = artistas.filter((a) => a.email);
const semEmail = artistas.filter((a) => !a.email);
const sqlLogins = `-- =====================================================================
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
--   Nenhum e-mail é enviado. Sem e-mail na planilha (sem login): ${semEmail.map((a) => a.nome).join(', ') || 'ninguém'}.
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
${comEmail.map((a) => `  (${q(a.email)}, ${q(a.nome)})`).join(',\n')};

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
where lower(p.email) in (${comEmail.map((a) => q(a.email)).join(', ')}) and p.usuario_id is not null;
`;
writeFileSync(new URL('../../supabase/carga/artistas_logins.sql', import.meta.url), sqlLogins);

console.log(`${artistas.length} artistas, ${todos.length} personagens, ${artistas.reduce((n, a) => n + a.personagens.length, 0)} vínculos`);
console.log('\nSem regra (entraram como estão escritos):');
for (const [b, r] of naoMapeados) console.log(`  ${b}  ->  ${r}`);
console.log('\nPersonagens finais:');
for (const p of todos) console.log(`  ${p}  (${porNome.get(p).length})`);
