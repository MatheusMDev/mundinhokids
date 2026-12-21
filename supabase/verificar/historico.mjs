// Verifica o histórico do evento num Postgres embutido (PGlite), sem Supabase.
// O histórico só pode mostrar alterações de verdade (nada de "salvou sem mudar"),
// sem linhas de ruído ao remarcar ou cancelar, e quem está na escala do evento
// lê o histórico dele, mas nunca as linhas financeiras.
//
//   npm run historico:verificar

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';

const pasta = (arquivo) => fileURLToPath(new URL(`../${arquivo}`, import.meta.url));

// Todas as migrações do repositório, em ordem de nome
const MIGRACOES = readdirSync(pasta('migrations')).filter((f) => f.endsWith('.sql')).sort().map((f) => `migrations/${f}`);

// O que o Supabase já traz pronto (Auth, Realtime e Storage, só o necessário)
const PREPARO = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
  create publication supabase_realtime;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select string_to_array(name, '/') $$;
  grant usage on schema public, auth, storage to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  alter default privileges in schema public grant all on tables    to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`;

let passaram = 0;
let falharam = 0;
async function teste(nome, fn) {
  try { await fn(); passaram++; console.log(`  ok   ${nome}`); }
  catch (erro) { falharam++; console.log(`  FALHA ${nome}\n        ${erro.message}`); }
}
const qtd = async (tx, sql) => Number((await tx.query(sql)).rows[0].n);

// Cada teste roda numa transação desfeita no fim
async function isolado(fn) {
  await db.transaction(async (tx) => { await fn(tx); await tx.rollback(); })
    .catch((erro) => { if (!String(erro.message).includes('rollback')) throw erro; });
}

const LOGIN = {
  gerente: '90000000-0000-0000-0000-000000000001',
  bruno: '90000000-0000-0000-0000-000000000003',
  julia: '90000000-0000-0000-0000-000000000004',
  paula: '90000000-0000-0000-0000-000000000005',
};
const PAULA_PROF = 'a0000000-0000-0000-0000-000000000010';
const JULIA_PROF = 'a0000000-0000-0000-0000-000000000001';
const FESTA = '10000000-0000-0000-0000-0000000000f1';
const FANTASIA = 'f0000000-0000-0000-0000-0000000000f1';
const ARTISTA = 'a0000000-0000-0000-0000-0000000000f1';

const db = new PGlite({ extensions: { btree_gist } });
await db.exec(PREPARO);
for (const arquivo of MIGRACOES) await db.exec(readFileSync(pasta(arquivo), 'utf8'));
await db.exec(readFileSync(pasta('seed.sql'), 'utf8'));
await db.exec(`insert into auth.users (id, email) values
  ('${LOGIN.gerente}', 'gerente@teste.com'), ('${LOGIN.bruno}', 'bruno@teste.com'),
  ('${LOGIN.julia}', 'julia@teste.com'), ('${LOGIN.paula}', 'paula@teste.com')`);
await db.exec(readFileSync(pasta('vincular_usuarios.sql'), 'utf8'));


const FESTA_BASE = `
  insert into personagens (id, nome) values ('b0000000-0000-0000-0000-0000000000f1', 'Personagem do teste');
  insert into fantasias (id, personagem_id, identificacao, tamanho, situacao)
    values ('${FANTASIA}', 'b0000000-0000-0000-0000-0000000000f1', 'Fantasia do teste', 'M', 'disponivel');
  insert into profissionais (id, nome, funcoes) values ('${ARTISTA}', 'Artista do teste', '{artista}');
  insert into profissional_personagens values ('${ARTISTA}', 'b0000000-0000-0000-0000-0000000000f1');
`;

// Cada passo roda sozinho (uma transação própria): o banco carimba atualizado_em a cada
// salvamento, então é preciso separar os comandos para reproduzir o que o app faz.
const OUTRO_LOCAL = 'd0000000-0000-0000-0000-000000000002';
let seq = 0;
const novoEvento = async (dias) => {
  const id = `10000000-0000-0000-0000-00000000a${String(++seq).padStart(3, '0')}`;
  await db.exec(`select set_config('app.uid', '${LOGIN.gerente}', false);
    insert into eventos (id, titulo, contratante_id, local_id, inicio, fim, situacao)
    values ('${id}', 'Festa do Teste', 'c0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001',
            now() + interval '${dias} days', now() + interval '${dias} days 3 hours', 'confirmado')`);
  return id;
};
const linhas = async (evento, tabela) => (await db.query(`select tabela, acao, antes, depois from historico
  where evento_id = '${evento}'${tabela ? ` and tabela = '${tabela}'` : ''} order by id`)).rows;
const mudancas = (h) => Object.keys(h.depois).filter((c) => JSON.stringify(h.antes?.[c]) !== JSON.stringify(h.depois[c]));
const escalar = (evento, prof = ARTISTA) => db.exec(`insert into evento_escala (evento_id, profissional_id, funcao, personagem_id, fantasia_id)
  values ('${evento}', '${prof}', 'artista', 'b0000000-0000-0000-0000-0000000000f1', '${FANTASIA}')`);

await db.exec(FESTA_BASE);
await db.exec(`insert into profissional_personagens values ('${JULIA_PROF}', 'b0000000-0000-0000-0000-0000000000f1')`);

console.log('\nHistórico: só alterações de verdade\n');

await teste('criar o evento gera uma linha', async () => {
  const e = await novoEvento(10);
  const l = await linhas(e);
  if (l.length !== 1 || l[0].acao !== 'INSERT') throw new Error(`veio ${JSON.stringify(l.map((x) => x.acao))}`);
});

await teste('salvar o evento sem mudar nada não gera linha', async () => {
  const e = await novoEvento(11);
  await db.exec(`update eventos set titulo = titulo where id = '${e}'`);
  await db.exec(`update eventos set orientacoes = orientacoes where id = '${e}'`);
  const l = await linhas(e, 'eventos');
  if (l.length !== 1) throw new Error(`esperado só a criação, veio ${l.length} linhas`);
});

await teste('mudar o local gera uma linha com o local como alteração', async () => {
  const e = await novoEvento(12);
  await db.exec(`update eventos set local_id = '${OUTRO_LOCAL}' where id = '${e}'`);
  const l = (await linhas(e, 'eventos')).filter((x) => x.acao === 'UPDATE');
  if (l.length !== 1) throw new Error(`esperado 1 alteração, veio ${l.length}`);
  const m = mudancas(l[0]).filter((c) => c !== 'atualizado_em');
  if (m.join() !== 'local_id') throw new Error(`mudou ${m.join()}`);
});

await teste('remarcar gera só a linha do evento, sem "escala atualizada" para cada pessoa', async () => {
  const e = await novoEvento(13);
  await escalar(e);
  await db.exec(`select remarcar_evento('${e}', now() + interval '20 days', now() + interval '20 days 3 hours', 'teste')`);
  const escala = (await linhas(e, 'evento_escala')).filter((x) => x.acao === 'UPDATE');
  if (escala.length !== 0) throw new Error(`${escala.length} linha(s) de escala a mais`);
  const ev = (await linhas(e, 'eventos')).filter((x) => x.acao === 'UPDATE');
  if (ev.length !== 1) throw new Error(`esperado 1 linha do evento, veio ${ev.length}`);
});

await teste('cancelar gera a linha do evento e não "saiu da escala" para cada pessoa', async () => {
  const e = await novoEvento(14);
  await escalar(e);
  await db.exec(`update eventos set situacao = 'cancelado', motivo_cancelamento = 'teste' where id = '${e}'`);
  const escala = (await linhas(e, 'evento_escala')).filter((x) => x.acao === 'UPDATE');
  if (escala.length !== 0) throw new Error(`${escala.length} linha(s) de saída da escala`);
  const ev = (await linhas(e, 'eventos')).filter((x) => x.acao === 'UPDATE');
  if (ev.length !== 1 || ev[0].depois.situacao !== 'cancelado') throw new Error('faltou a linha do cancelamento');
});

await teste('tirar alguém da escala com o evento ativo continua sendo registrado', async () => {
  const e = await novoEvento(15);
  await escalar(e);
  await db.exec(`update evento_escala set ativo = false where evento_id = '${e}'`);
  const l = (await linhas(e, 'evento_escala')).filter((x) => x.acao === 'UPDATE');
  if (l.length !== 1 || mudancas(l[0]).join() !== 'ativo') throw new Error('saída da escala não registrada');
});

await teste('salvar a escala sem mudar nada não gera linha', async () => {
  const e = await novoEvento(16);
  await escalar(e);
  await db.exec(`update evento_escala set funcao = funcao where evento_id = '${e}'`);
  if ((await linhas(e, 'evento_escala')).length !== 1) throw new Error('gerou linha a mais');
});

console.log('\nHistórico: quem pode ler\n');

const leitura = async (login, evento) => {
  let r;
  await db.transaction(async (tx) => {
    await tx.exec(`set local role authenticated; set local app.uid = '${login}'`);
    r = (await tx.query(`select tabela, financeiro from historico where evento_id = '${evento}'`)).rows;
    await tx.rollback();
  }).catch((erro) => { if (!String(erro.message).includes('rollback')) throw erro; });
  return r;
};
const evento = await novoEvento(30);
await escalar(evento, JULIA_PROF);
await db.exec(`update eventos set orientacoes = 'levar balões' where id = '${evento}';
  insert into evento_financeiro (evento_id, valor_contratado) values ('${evento}', 1500)`);

await teste('quem está na escala lê o histórico do evento, sem as linhas financeiras', async () => {
  const l = await leitura(LOGIN.julia, evento);
  if (!l.some((x) => x.tabela === 'eventos')) throw new Error('não viu o histórico do evento');
  if (l.some((x) => x.financeiro)) throw new Error('viu linha financeira');
});

await teste('quem não está no evento não lê o histórico dele', async () => {
  const l = await leitura(LOGIN.bruno, evento);
  if (l.length !== 0) throw new Error(`viu ${l.length} linha(s)`);
});

await teste('a gestão continua lendo tudo, inclusive o financeiro', async () => {
  const l = await leitura(LOGIN.gerente, evento);
  if (!l.some((x) => x.financeiro)) throw new Error('gerente não viu o financeiro');
  if (!l.some((x) => x.tabela === 'eventos')) throw new Error('gerente não viu o evento');
});

console.log(`\n${passaram} passaram, ${falharam} falharam\n`);
process.exit(falharam ? 1 : 0);
