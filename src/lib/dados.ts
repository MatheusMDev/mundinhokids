// Carrega a base do Supabase no mesmo formato dos dados de exemplo.
// Cada tabela já vem filtrada pelas permissões do banco (RLS): a Assistente
// recebe valores fora do Painel, o artista só os próprios eventos, e assim por diante.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { BaseDados, Historico, TrocaParaMim } from './tipos';
import { diaCurto, hora, moeda } from './formato';
import { ROTULO_SITUACAO } from './consultas';

const TABELAS = [
  'usuarios', 'profissionais', 'disponibilidade_semanal', 'personagens', 'profissional_personagens', 'contratantes', 'locais',
  'documentos_artistas', 'videos_eventos', 'multas_cancelamento', 'observacoes_artistas_eventos',
  'fantasias', 'veiculos', 'eventos', 'evento_escala', 'reservas_veiculo', 'evento_financeiro',
  'recebimentos', 'pagamentos_profissionais', 'despesas', 'adicionais_produtores', 'substituicoes', 'conferencias_fantasia',
  'notificacoes', 'notificacao_preferencias', 'profissionais_notas', 'contratantes_notas',
] as const;

interface LinhaHistorico {
  id: number;
  tabela: string;
  evento_id: string | null;
  acao: 'INSERT' | 'UPDATE';
  financeiro: boolean;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
  usuario_id: string | null;
  em: string;
}

/** O Supabase corta cada resposta (1.000 linhas por padrão) sem avisar */
const BLOCO = 1000;

/** Colunas que não se repetem, para os blocos não pularem nem duplicarem linhas */
const CHAVES: Partial<Record<(typeof TABELAS)[number], string[]>> = {
  profissional_personagens: ['profissional_id', 'personagem_id'],
  disponibilidade_semanal: ['profissional_id', 'semana_inicio', 'dia'],
  notificacao_preferencias: ['usuario_id', 'tipo'],
  evento_financeiro: ['evento_id'],
  profissionais_notas: ['profissional_id'],
  contratantes_notas: ['contratante_id'],
};

/** Uma busca só, como sempre; se vier cheia, busca tudo de novo em blocos ordenados */
async function buscarTabela(cliente: SupabaseClient, tabela: (typeof TABELAS)[number]) {
  const primeira = await cliente.from(tabela).select('*');
  if (primeira.error || (primeira.data?.length ?? 0) < BLOCO) return primeira;
  const linhas: unknown[] = [];
  for (let de = 0; ; de += BLOCO) {
    let consulta = cliente.from(tabela).select('*');
    for (const coluna of CHAVES[tabela] ?? ['id']) consulta = consulta.order(coluna);
    const bloco = await consulta.range(de, de + BLOCO - 1);
    if (bloco.error) return bloco;
    linhas.push(...bloco.data);
    if (bloco.data.length < BLOCO) return { ...bloco, data: linhas };
  }
}

export async function carregarBase(cliente: SupabaseClient): Promise<BaseDados> {
  const [configuracoes, historico, trocasParaMim, disponiveis, recorrentes, ...tabelas] = await Promise.all([
    cliente.from('configuracoes').select('chave, valor'),
    cliente.from('historico').select('*').order('em', { ascending: false }).limit(500),
    cliente.rpc('trocas_para_mim'),
    cliente.rpc('profissionais_disponiveis'),
    cliente.from('despesas_recorrentes').select('*'),
    ...TABELAS.map((t) => buscarTabela(cliente, t)),
  ]);

  // Os pedidos de troca para o substituto são um extra: se a função ainda não existir no banco, a tela segue sem eles
  if (trocasParaMim.error) console.warn('trocas_para_mim indisponível:', trocasParaMim.error.message);
  const funcaoAusente = !!disponiveis.error
    && ['PGRST202', '42883'].includes(disponiveis.error.code)
    && disponiveis.error.message.includes('profissionais_disponiveis');
  // O site pode ser publicado antes de a migração ser aplicada: sem a tabela, o resto carrega
  const semRecorrentes = !!recorrentes.error && ['PGRST205', '42P01'].includes(recorrentes.error.code);
  const erro = [configuracoes, historico, ...(semRecorrentes ? [] : [recorrentes]), ...(funcaoAusente ? [] : [disponiveis]), ...tabelas].find((r) => r.error)?.error;
  if (erro) throw new Error(erro.message);

  const base = Object.fromEntries(TABELAS.map((t, i) => [t, tabelas[i].data ?? []])) as unknown as Omit<BaseDados, 'configuracoes' | 'historico' | 'trocas_para_mim'>;
  if (funcaoAusente) {
    // Compatibilidade durante a implantação: só libera quem tem login ativo
    // comprovado nas linhas que a RLS permite ler. Sem login ou login oculto
    // não é possível distinguir cadastro legítimo de sobra de exclusão antiga.
    const loginsAtivos = new Set(base.usuarios.filter((u) => u.ativo).map((u) => u.id));
    base.profissionais_disponiveis = base.profissionais
      .filter((p) => p.ativo && p.usuario_id !== null && loginsAtivos.has(p.usuario_id))
      .map((p) => p.id);
  } else {
    base.profissionais_disponiveis = (disponiveis.data ?? []).map((p: { id: string }) => p.id);
  }

  return {
    ...base,
    // numeric vem como número no PostgREST; garante mesmo assim
    evento_financeiro: base.evento_financeiro.map((f) => ({ ...f, valor_contratado: Number(f.valor_contratado) })),
    recebimentos: base.recebimentos.map((r) => ({ ...r, valor: Number(r.valor) })),
    pagamentos_profissionais: base.pagamentos_profissionais.map((p) => ({ ...p, valor_combinado: Number(p.valor_combinado) })),
    despesas: base.despesas.map((d) => ({ ...d, valor: Number(d.valor) })),
    adicionais_produtores: base.adicionais_produtores.map((a) => ({ ...a, valor: Number(a.valor), foto_tamanho: Number(a.foto_tamanho) })),
    multas_cancelamento: base.multas_cancelamento.map((m) => ({
      ...m, percentual: m.percentual === null ? null : Number(m.percentual),
      valor_base: Number(m.valor_base), valor: Number(m.valor),
    })),
    despesas_recorrentes: semRecorrentes ? undefined : (recorrentes.data ?? []).map((r) => ({ ...r, valor: Number(r.valor) })),
    trocas_para_mim: (trocasParaMim.data ?? []) as TrocaParaMim[],
    configuracoes: Object.fromEntries((configuracoes.data ?? []).map((c) => [c.chave, c.valor])),
    historico: (historico.data as LinhaHistorico[] ?? []).map((h) => resumirHistorico(h, base)).filter((h): h is Historico => h !== null),
  };
}

type Linha = Record<string, unknown>;
const texto = (v: unknown) => (typeof v === 'string' ? v : '');

/** Transforma a linha de histórico (tabela, antes, depois) numa frase para a tela */
/** Campos que o banco preenche sozinho: mudar só eles não é uma alteração de verdade */
const CAMPOS_AUTOMATICOS = ['atualizado_em', 'periodo'];

/** Nomes (em português) dos campos do evento que aparecem no histórico quando mudam */
const CAMPOS_DO_EVENTO: Record<string, string> = {
  titulo: 'título', contratante_id: 'contratante', aniversariante: 'aniversariante', idade: 'idade',
  tem_maquiagem: 'maquiagem', maquiagem_pessoas: 'pessoas na maquiagem', orientacoes: 'orientações',
};

function resumirHistorico(h: LinhaHistorico, base: Omit<BaseDados, 'configuracoes' | 'historico' | 'trocas_para_mim'>): Historico | null {
  const antes: Linha = h.antes ?? {};
  const depois: Linha = h.depois ?? {};
  const nomeProfissional = (id: unknown) => base.profissionais.find((p) => p.id === id)?.nome ?? 'Profissional';
  const nomeLocal = (id: unknown) => base.locais.find((l) => l.id === id)?.nome ?? 'outro local';
  const mudou = (campo: string) => JSON.stringify(antes[campo] ?? null) !== JSON.stringify(depois[campo] ?? null);
  const evento = base.eventos.find((e) => e.id === h.evento_id);
  let descricao = 'Alteração registrada';

  // Registros antigos em que só mudou algo automático (ex.: salvar sem alterar nada): não mostrar
  if (h.acao === 'UPDATE' && !Object.keys({ ...antes, ...depois }).some((c) => !CAMPOS_AUTOMATICOS.includes(c) && mudou(c))) return null;

  switch (h.tabela) {
    case 'eventos':
      if (h.acao === 'INSERT') descricao = 'Evento criado';
      else if (mudou('inicio')) {
        descricao = diaCurto(texto(antes.inicio)) === diaCurto(texto(depois.inicio))
          ? `Horário alterado de ${hora(texto(antes.inicio))} para ${hora(texto(depois.inicio))}`
          : `Remarcado de ${diaCurto(texto(antes.inicio))} para ${diaCurto(texto(depois.inicio))}, ${hora(texto(depois.inicio))}`;
      } else if (mudou('situacao')) {
        const situacao = ROTULO_SITUACAO[depois.situacao as keyof typeof ROTULO_SITUACAO] ?? texto(depois.situacao);
        descricao = depois.situacao === 'cancelado' ? `Evento cancelado: ${texto(depois.motivo_cancelamento)}` : `Situação: ${situacao}`;
      } else {
        const partes: string[] = [];
        if (mudou('local_id')) partes.push(`Local alterado de ${nomeLocal(antes.local_id)} para ${nomeLocal(depois.local_id)}`);
        const outros = Object.keys(CAMPOS_DO_EVENTO).filter(mudou).map((c) => CAMPOS_DO_EVENTO[c]);
        if (outros.length) partes.push(`${partes.length ? 'alterados' : 'Alterado'}: ${outros.join(', ')}`);
        if (!partes.length) return null; // só mudou algo interno (ex.: id do Google Agenda)
        descricao = partes.join(' · ');
      }
      break;
    case 'evento_escala':
      if (h.acao === 'INSERT') descricao = `${nomeProfissional(depois.profissional_id)} entrou na escala`;
      else if (antes.ativo && !depois.ativo) {
        // o cancelamento do evento desativa a escala inteira e já tem a própria linha
        if (evento?.situacao === 'cancelado') return null;
        descricao = `${nomeProfissional(depois.profissional_id)} saiu da escala`;
      } else if (!antes.ativo && depois.ativo) descricao = `${nomeProfissional(depois.profissional_id)} voltou para a escala`;
      else descricao = `Escala de ${nomeProfissional(depois.profissional_id)} atualizada`;
      break;
    case 'reservas_veiculo':
      if (h.acao === 'INSERT') descricao = `Veículo reservado por ${nomeProfissional(depois.responsavel_id)}`;
      else if (antes.ativo && !depois.ativo) {
        if (evento?.situacao === 'cancelado') return null;
        descricao = 'Reserva do veículo cancelada';
      } else if (!antes.devolvido_em && depois.devolvido_em) descricao = 'Veículo devolvido';
      else descricao = 'Reserva do veículo alterada';
      break;
    case 'evento_financeiro':
      if (h.acao === 'UPDATE' && mudou('valor_contratado')) {
        descricao = `Valor contratado alterado de ${moeda(Number(antes.valor_contratado ?? 0))} para ${moeda(Number(depois.valor_contratado ?? 0))}`;
      } else if (h.acao === 'UPDATE') descricao = 'Observações do financeiro alteradas';
      else descricao = `Valor contratado: ${moeda(Number(depois.valor_contratado ?? 0))}`;
      break;
    case 'recebimentos':
      descricao = h.acao === 'UPDATE' && mudou('valor')
        ? `Recebimento alterado de ${moeda(Number(antes.valor ?? 0))} para ${moeda(Number(depois.valor ?? 0))}`
        : h.acao === 'UPDATE' ? 'Recebimento alterado' : `Recebimento de ${moeda(Number(depois.valor ?? 0))}`;
      break;
    case 'pagamentos_profissionais':
      descricao = depois.cancelado_em && !antes.cancelado_em
        ? `Pagamento pendente de ${nomeProfissional(depois.profissional_id)} cancelado ao sair da escala: ${moeda(Number(depois.valor_combinado ?? 0))}`
        : `Pagamento de ${nomeProfissional(depois.profissional_id)}: ${moeda(Number(depois.valor_combinado ?? 0))} · ${texto(depois.situacao)}`;
      break;
    case 'despesas':
      descricao = `Despesa: ${texto(depois.descricao)} (${moeda(Number(depois.valor ?? 0))})`;
      break;
    case 'adicionais_produtores': {
      const produtor = nomeProfissional(depois.produtor_id);
      const valor = moeda(Number(depois.valor ?? 0));
      descricao = depois.cancelado_em && !antes.cancelado_em
        ? `Adicional de ${produtor} cancelado: ${valor}`
        : `Adicional de ${produtor}: ${texto(depois.descricao)} (${valor})`;
      break;
    }
  }

  return {
    id: h.id,
    evento_id: h.evento_id,
    descricao,
    financeiro: h.financeiro,
    usuario_nome: base.usuarios.find((u) => u.id === h.usuario_id)?.nome ?? 'Sistema',
    em: h.em,
  };
}
