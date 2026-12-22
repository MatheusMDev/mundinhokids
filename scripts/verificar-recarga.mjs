// Regressões da recarga da base (src/lib/recarga.ts), sem rede nem Supabase.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../src/lib/recarga.ts', import.meta.url))],
  bundle: true, write: false, format: 'esm',
});
const { criarRecarga } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));

function montar(opcoes = {}) {
  const m = { buscas: [], aplicados: [], erros: [], relogio: 0 };
  m.recarga = criarRecarga({
    buscar: () => new Promise((resolver, rejeitar) => m.buscas.push({ resolver, rejeitar })),
    aplicar: (v) => m.aplicados.push(v),
    falhar: (e) => m.erros.push(e),
    agora: () => m.relogio,
    ...opcoes,
  });
  return m;
}
const folga = () => new Promise((r) => setTimeout(r, 0));
let passaram = 0;
async function teste(nome, fn) { await fn(); passaram++; console.log('  ok   ' + nome); }

await teste('relógio não acumula buscas enquanto uma não termina', async () => {
  const m = montar();
  m.recarga.periodica(); m.recarga.periodica(); m.recarga.periodica();
  assert.equal(m.buscas.length, 1);
  m.buscas[0].resolver('a'); await folga();
  assert.equal(m.buscas.length, 1);
  assert.deepEqual(m.aplicados, ['a']);
});

await teste('quem grava durante uma busca espera a busca seguinte', async () => {
  const m = montar();
  m.recarga.periodica();
  let terminou = false;
  void m.recarga.buscarAgora().then(() => { terminou = true; });
  void m.recarga.buscarAgora();
  m.buscas[0].resolver('antiga'); await folga();
  assert.equal(m.buscas.length, 2);
  assert.equal(terminou, false);
  m.buscas[1].resolver('nova'); await folga();
  assert.equal(terminou, true);
  assert.equal(m.buscas.length, 2);
  assert.deepEqual(m.aplicados, ['antiga', 'nova']);
});

await teste('falhas seguidas aumentam a espera, até 5 minutos, e o sucesso zera', async () => {
  const m = montar();
  m.recarga.periodica();
  for (const espera of [30_000, 60_000, 120_000, 240_000, 300_000, 300_000]) {
    const antes = m.buscas.length;
    m.buscas.at(-1).rejeitar(new Error('504')); await folga();
    m.relogio += espera - 1;
    m.recarga.periodica(); m.recarga.avisoDeNovidade();
    assert.equal(m.buscas.length, antes);
    m.relogio += 1;
    m.recarga.periodica();
    assert.equal(m.buscas.length, antes + 1);
  }
  m.buscas.at(-1).resolver('voltou'); await folga();
  const antes = m.buscas.length;
  m.recarga.periodica();
  assert.equal(m.buscas.length, antes + 1);
});

await teste('"Tentar de novo" não espera', async () => {
  const m = montar();
  m.recarga.periodica();
  m.buscas[0].rejeitar(new Error('504')); await folga();
  void m.recarga.buscarAgora();
  assert.equal(m.buscas.length, 2);
  assert.equal(m.erros.length, 1);
});

await teste('busca sem resposta vira erro e não trava as próximas', async () => {
  const m = montar({ limiteMs: 5 });
  await m.recarga.buscarAgora();
  assert.equal(m.erros.length, 1);
  void m.recarga.buscarAgora();
  assert.equal(m.buscas.length, 2);
  m.buscas[1].resolver('ok'); await folga();
  assert.deepEqual(m.aplicados, ['ok']);
});

await teste('depois de sair, a resposta atrasada é descartada', async () => {
  const m = montar();
  void m.recarga.buscarAgora(); void m.recarga.buscarAgora();
  m.recarga.cancelar();
  m.buscas[0].resolver('da sessão anterior'); await folga();
  assert.deepEqual(m.aplicados, []);
  assert.equal(m.buscas.length, 1);
});

console.log(`${passaram} verificações da recarga passaram.`);
