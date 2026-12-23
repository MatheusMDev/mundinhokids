import type { BaseDados } from './tipos';
import { eventosOrdenados, financeiroDoEvento } from './consultas';
import { chaveDia } from './formato';

/** Datas AAAA-MM-DD, incluindo as duas pontas */
export interface Intervalo { de: string; ate: string }

export type Periodo = 'mes' | 'anterior' | 'dia' | 'intervalo' | 'tudo';

/** Transforma a escolha do filtro em datas; `null` é "Tudo". `hoje` é AAAA-MM-DD. */
export function intervaloDoPeriodo(periodo: Periodo, hoje: string, de = hoje, ate = hoje): Intervalo | null {
  if (periodo === 'tudo') return null;
  if (periodo === 'dia') return { de, ate: de };
  if (periodo === 'intervalo') return de <= ate ? { de, ate } : { de: ate, ate: de };
  const [ano, mes] = hoje.split('-').map(Number);
  const primeiro = new Date(Date.UTC(ano, mes - (periodo === 'anterior' ? 2 : 1), 1));
  const ultimo = new Date(Date.UTC(primeiro.getUTCFullYear(), primeiro.getUTCMonth() + 1, 0));
  return { de: primeiro.toISOString().slice(0, 10), ate: ultimo.toISOString().slice(0, 10) };
}

// A despesa não tem data de pagamento: a recorrente vale no vencimento; as outras, no dia do lançamento
function dataDaDespesa(db: BaseDados, d: BaseDados['despesas'][number]) {
  const dia = db.despesas_recorrentes?.find((r) => r.id === d.recorrente_id)?.dia;
  if (!dia || !d.competencia) return chaveDia(d.criado_em);
  const [ano, mes] = d.competencia.split('-').map(Number);
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${d.competencia.slice(0, 7)}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}

/**
 * Consolida os registros existentes. Sem período, soma tudo. Com período: festas pela data da festa,
 * recebimentos pela data em que entraram e despesas pela data da despesa.
 */
export function resumoDoFinanceiro(db: BaseDados, periodo: Intervalo | null = null) {
  const dentro = (data: string) => !periodo || (data >= periodo.de && data <= periodo.ate);
  const eventoNoPeriodo = (inicio: string) => !periodo || dentro(chaveDia(inicio));
  const despesasDoPeriodo = periodo
    ? db.despesas.filter((d) => d.aprovacao !== 'recusada' && dentro(dataDaDespesa(db, d)))
    : db.despesas;
  const eventos = eventosOrdenados(db).filter((e) => e.situacao !== 'cancelado' && eventoNoPeriodo(e.inicio)
    && (db.evento_financeiro.some((f) => f.evento_id === e.id)
      || db.pagamentos_profissionais.some((p) => p.evento_id === e.id && !p.cancelado_em)))
    .map((evento) => {
      const financeiro = financeiroDoEvento(db, evento.id);
      const aPagar = financeiro.pagamentos.filter((p) => p.situacao === 'pendente').reduce((s, p) => s + p.valor_combinado, 0);
      return { evento, ...financeiro, aPagar };
    });
  const despesasGerais = db.despesas.filter((d) => !d.evento_id && (!periodo || dentro(dataDaDespesa(db, d)))).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  const adicionaisGerais = (db.adicionais_produtores ?? []).filter((a) => dentro(a.data)).sort((a, b) => b.data.localeCompare(a.data) || b.criado_em.localeCompare(a.criado_em));
  const pendentesAprovacao = despesasDoPeriodo.filter((d) => d.aprovacao === 'pendente');
  const multasCancelamento = (db.multas_cancelamento ?? []).filter((m) => !periodo || dentro(chaveDia(m.aplicado_em))).map((multa) => ({
    ...multa,
    evento: db.eventos.find((evento) => evento.id === multa.evento_id),
    responsavel: db.usuarios?.find((usuario) => usuario.id === multa.aplicado_por)?.nome ?? 'Gestão',
  })).sort((a, b) => b.aplicado_em.localeCompare(a.aplicado_em));
  const totais = eventos.reduce((t, r) => ({
    contratado: t.contratado + r.contratado, recebido: t.recebido + r.recebido,
    aPagar: t.aPagar + r.aPagar, despesas: t.despesas + r.despesas,
  }), { contratado: 0, recebido: 0, aPagar: 0, despesas: despesasGerais.reduce((s, d) => s + d.valor, 0) });

  // "A receber" é sempre o que falta das festas do período, mesmo que parte tenha entrado em outra data
  const aReceber = eventos.reduce((s, r) => s + Math.max(0, r.contratado - r.recebido), 0);
  if (periodo) {
    totais.recebido = db.recebimentos.filter((r) => dentro(r.recebido_em)).reduce((s, r) => s + r.valor, 0);
    totais.despesas = despesasDoPeriodo.reduce((s, d) => s + d.valor, 0);
  }

  const equipe = new Map<string, { id: string; nome: string; total: number; eventos: { id: string; titulo: string; valor: number }[] }>();
  let equipeForaDoPeriodo = 0;
  for (const p of db.pagamentos_profissionais.filter((x) => x.situacao === 'pendente' && !x.cancelado_em)) {
    const festa = db.eventos.find((e) => e.id === p.evento_id);
    if (periodo && !(festa && eventoNoPeriodo(festa.inicio))) { equipeForaDoPeriodo += p.valor_combinado; continue; }
    const atual = equipe.get(p.profissional_id)
      ?? { id: p.profissional_id, nome: db.profissionais.find((x) => x.id === p.profissional_id)?.nome ?? 'Profissional', total: 0, eventos: [] };
    atual.total += p.valor_combinado;
    atual.eventos.push({ id: p.evento_id, titulo: db.eventos.find((e) => e.id === p.evento_id)?.titulo ?? 'Evento', valor: p.valor_combinado });
    equipe.set(p.profissional_id, atual);
  }
  const pagamentosPendentes = [...equipe.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
  // O indicador deve coincidir com a lista, inclusive obrigações de eventos cancelados.
  totais.aPagar = pagamentosPendentes.reduce((s, p) => s + p.total, 0);
  return { eventos, despesasGerais, adicionaisGerais, multasCancelamento, pendentesAprovacao, totais, equipe: pagamentosPendentes, aReceber, equipeForaDoPeriodo };
}

export interface Lancamento {
  id: string;
  data: string;
  grupo: 'Recebimento' | 'Pagamento da equipe' | 'Despesa';
  titulo: string;
  detalhe: string;
  valor: number;
  eventoId: string | null;
}

/** O que entrou e saiu no período, do mais recente para o mais antigo. Despesa recusada não conta. */
export function movimentacoes(db: BaseDados, periodo: Intervalo | null) {
  const dentro = (data: string) => !periodo || (data >= periodo.de && data <= periodo.ate);
  const evento = (id: string) => db.eventos.find((e) => e.id === id)?.titulo ?? 'Evento';
  const pessoa = (id: string) => db.profissionais.find((p) => p.id === id)?.nome ?? 'Profissional';
  const entradas: Lancamento[] = db.recebimentos.filter((r) => dentro(r.recebido_em)).map((r) => ({
    id: r.id, data: r.recebido_em, grupo: 'Recebimento', titulo: evento(r.evento_id), detalhe: r.forma ?? '', valor: r.valor, eventoId: r.evento_id,
  }));
  const saidas: Lancamento[] = [
    ...db.pagamentos_profissionais.filter((p) => p.situacao === 'pago' && !!p.pago_em && dentro(p.pago_em) && !p.cancelado_em).map((p): Lancamento => ({
      id: p.id, data: p.pago_em!, grupo: 'Pagamento da equipe', titulo: pessoa(p.profissional_id), detalhe: evento(p.evento_id), valor: p.valor_combinado, eventoId: p.evento_id,
    })),
    ...db.despesas.filter((d) => d.aprovacao !== 'recusada' && dentro(dataDaDespesa(db, d))).map((d): Lancamento => ({
      id: d.id, data: dataDaDespesa(db, d), grupo: 'Despesa', titulo: d.descricao,
      detalhe: [d.evento_id ? evento(d.evento_id) : 'Geral', d.aprovacao === 'pendente' ? 'aguardando aprovação' : ''].filter(Boolean).join(' · '),
      valor: d.valor, eventoId: d.evento_id,
    })),
  ];
  const soma = (itens: Lancamento[]) => itens.reduce((s, i) => s + Math.round(i.valor * 100), 0) / 100;
  const entrou = soma(entradas);
  const saiu = soma(saidas);
  const dias = [...new Set([...entradas, ...saidas].map((i) => i.data))].sort().reverse().map((data) => {
    const doDia = { entradas: entradas.filter((i) => i.data === data), saidas: saidas.filter((i) => i.data === data) };
    return { data, ...doDia, saldo: Math.round((soma(doDia.entradas) - soma(doDia.saidas)) * 100) / 100 };
  });
  return { entradas, saidas, dias, entrou, saiu, saldo: Math.round((entrou - saiu) * 100) / 100 };
}

/** Há recorrente ativa com o dia já alcançado e ainda sem a despesa daquele mês? `hoje` é AAAA-MM-DD. */
export function temRecorrentePendente(db: BaseDados, hoje: string) {
  return (db.despesas_recorrentes ?? []).some((r) => {
    if (!r.ativa) return false;
    let [ano, mes] = r.inicio.split('-').map(Number);
    for (;;) {
      const prefixo = `${ano}-${String(mes).padStart(2, '0')}`;
      const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
      if (`${prefixo}-${String(Math.min(r.dia, ultimo)).padStart(2, '0')}` > hoje) return false;
      if (!r.meses_excluidos?.some((m) => m.startsWith(prefixo))
        && !db.despesas.some((d) => d.recorrente_id === r.id && d.competencia?.startsWith(prefixo))) return true;
      if (++mes > 12) { mes = 1; ano++; }
    }
  });
}
