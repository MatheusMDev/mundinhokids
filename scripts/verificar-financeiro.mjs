import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const result = await build({ entryPoints: [raiz + 'src/lib/financeiro.ts'], bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent' });
const modulo = new Module(raiz + 'scripts/financeiro-test.cjs');
modulo.filename = modulo.id;
modulo._compile(result.outputFiles[0].text, modulo.filename);
const { resumoDoFinanceiro, movimentacoes, intervaloDoPeriodo } = modulo.exports;
const base = {
  eventos: [
    { id: 'e1', titulo: 'Evento parcial', inicio: '2026-11-06T18:00:00Z', situacao: 'confirmado' },
    { id: 'e2', titulo: 'Evento pago', inicio: '2026-11-07T18:00:00Z', situacao: 'confirmado' },
    { id: 'e3', titulo: 'Evento cancelado', inicio: '2026-11-08T18:00:00Z', situacao: 'cancelado' },
  ],
  profissionais: [{ id: 'p1', nome: 'Profissional antigo', ativo: false, excluido_em: '2026-11-01' }, { id: 'p2', nome: 'Profissional ativo', ativo: true }],
  evento_financeiro: [{ evento_id: 'e1', valor_contratado: 1000 }, { evento_id: 'e2', valor_contratado: 500 }, { evento_id: 'e3', valor_contratado: 600 }],
  recebimentos: [{ evento_id: 'e1', valor: 400 }, { evento_id: 'e2', valor: 500 }],
  pagamentos_profissionais: [
    { evento_id: 'e1', profissional_id: 'p1', valor_combinado: 150, situacao: 'pendente' },
    { evento_id: 'e1', profissional_id: 'p2', valor_combinado: 50, situacao: 'pago' },
    { evento_id: 'e2', profissional_id: 'p1', valor_combinado: 100, situacao: 'pendente' },
    { evento_id: 'e3', profissional_id: 'p2', valor_combinado: 60, situacao: 'pendente' },
  ],
  multas_cancelamento: [
    { id: 'm1', evento_id: 'e3', tipo: 'percentual', percentual: 10, valor_base: 600, valor: 60, justificativa: 'Teste', aplicado_por: 'u1', aplicado_em: '2026-11-09' },
  ],
  despesas: [
    { id: 'd1', evento_id: 'e1', valor: 100, criado_em: '2026-11-01', aprovacao: 'aprovada' },
    { id: 'd2', evento_id: null, valor: 40, criado_em: '2026-11-02', aprovacao: 'pendente' },
    { id: 'd3', evento_id: null, valor: 10, criado_em: '2026-11-03', aprovacao: 'nao_requer' },
  ],
};
let passou = 0;
function teste(nome, fn) { fn(); passou++; console.log('ok ' + nome); }
const r = resumoDoFinanceiro(base);
teste('totais de contratado, recebido e despesas preservados', () => assert.deepEqual(r.totais, { contratado: 1500, recebido: 900, aPagar: 310, despesas: 150 }));
teste('situação parcial e paga por evento', () => assert.deepEqual(r.eventos.map(e => e.situacao), ['parcial', 'pago']));
teste('multa de evento cancelado fica em lista separada e não duplica contratado/recebido', () => {
  assert.equal(r.multasCancelamento.length, 1);
  assert.equal(r.multasCancelamento[0].valor, 60);
  assert.equal(r.totais.contratado, 1500);
  assert.equal(r.totais.recebido, 900);
});
teste('equipe a pagar por evento exclui valores já pagos', () => assert.deepEqual(r.eventos.map(e => e.aPagar), [150, 100]));
teste('pendências agrupadas por profissional, com eventos e valores', () => assert.deepEqual(r.equipe.map(p => ({ nome: p.nome, total: p.total, eventos: p.eventos.length })), [
  { nome: 'Profissional antigo', total: 250, eventos: 2 }, { nome: 'Profissional ativo', total: 60, eventos: 1 },
]));
teste('indicador da equipe corresponde à lista mesmo com evento cancelado', () => assert.equal(r.totais.aPagar, r.equipe.reduce((s,p)=>s+p.total,0)));
teste('profissionais excluídos continuam identificados nas obrigações financeiras', () => assert.equal(r.equipe[0].nome, 'Profissional antigo'));
teste('despesas gerais ordenadas e aprovações contadas', () => { assert.deepEqual(r.despesasGerais.map(d => d.id), ['d3', 'd2']); assert.equal(r.pendentesAprovacao.length, 1); });
teste('zero e estado vazio não produzem NaN nem pendências fictícias', () => {
  const vazia = resumoDoFinanceiro(Object.fromEntries(Object.keys(base).map(k=>[k,[]])));
  assert.deepEqual(vazia.totais,{contratado:0,recebido:0,aPagar:0,despesas:0}); assert.equal(vazia.equipe.length,0);
});
teste('consolidação não altera dados carregados', () => { const antes=JSON.stringify(base); resumoDoFinanceiro(base); assert.equal(JSON.stringify(base),antes); });
teste('movimento do dia soma o que entrou e saiu, sem recusadas nem cancelados', () => {
  const m = movimentacoes({
    ...base,
    recebimentos: [{ id: 'r1', evento_id: 'e1', valor: 400, recebido_em: '2026-11-05' }, { id: 'r2', evento_id: 'e2', valor: 500, recebido_em: '2026-11-06' }],
    pagamentos_profissionais: [
      { id: 'g1', evento_id: 'e1', profissional_id: 'p1', valor_combinado: 150, situacao: 'pago', pago_em: '2026-11-05' },
      { id: 'g2', evento_id: 'e1', profissional_id: 'p2', valor_combinado: 90, situacao: 'pago', pago_em: '2026-11-05', cancelado_em: '2026-11-05' },
    ],
    despesas: [
      { id: 'd1', evento_id: null, descricao: 'Balões', valor: 30, criado_em: '2026-11-05T12:00:00Z', aprovacao: 'nao_requer' },
      { id: 'd2', evento_id: null, descricao: 'Recusada', valor: 99, criado_em: '2026-11-05T12:00:00Z', aprovacao: 'recusada' },
      { id: 'd3', evento_id: null, descricao: 'Salário', valor: 100, criado_em: '2026-11-20T12:00:00Z', aprovacao: 'nao_requer', recorrente_id: 'x', competencia: '2026-11-01' },
    ],
    despesas_recorrentes: [{ id: 'x', dia: 5 }],
  }, { de: '2026-11-05', ate: '2026-11-05' });
  assert.deepEqual([m.entrou, m.saiu, m.saldo, m.entradas.length, m.saidas.length], [400, 280, 120, 1, 3]);
});
teste('período do filtro vira datas, inclusive na virada do ano', () => {
  assert.deepEqual(intervaloDoPeriodo('mes', '2028-02-10'), { de: '2028-02-01', ate: '2028-02-29' });
  assert.deepEqual(intervaloDoPeriodo('anterior', '2027-01-15'), { de: '2026-12-01', ate: '2026-12-31' });
  assert.deepEqual(intervaloDoPeriodo('intervalo', '2026-11-01', '2026-11-09', '2026-11-03'), { de: '2026-11-03', ate: '2026-11-09' });
  assert.equal(intervaloDoPeriodo('tudo', '2026-11-01'), null);
});
teste('com período, cada total usa a sua data e a equipe de fora é avisada', () => {
  const p = resumoDoFinanceiro({
    ...base,
    recebimentos: [{ evento_id: 'e1', valor: 400, recebido_em: '2026-10-20' }, { evento_id: 'e2', valor: 500, recebido_em: '2026-11-06' }],
    despesas: [{ id: 'd1', evento_id: null, valor: 40, criado_em: '2026-11-06T12:00:00Z', aprovacao: 'nao_requer' }, { id: 'd2', evento_id: null, valor: 7, criado_em: '2026-12-01T12:00:00Z', aprovacao: 'nao_requer' }],
  }, { de: '2026-11-06', ate: '2026-11-06' });
  assert.deepEqual(p.totais, { contratado: 1000, recebido: 500, aPagar: 150, despesas: 40 });
  assert.equal(p.aReceber, 600);
  assert.equal(p.equipeForaDoPeriodo, 160);
});
console.log(passou + ' testes do Financeiro passaram');
