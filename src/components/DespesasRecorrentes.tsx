// Despesas que se repetem todo mês (salários, aluguel). Só Direção e Gerência.

import { useEffect, useRef, useState } from 'react';
import { Campo, Dialogo, Linha, Marcador } from './Formulario';
import { Icone } from './Icone';
import { Confirmacao } from './Confirmacao';
import { useEstado } from '../lib/estado';
import { excluirDespesaRecorrente, gerarDespesasRecorrentes, salvarDespesaRecorrente } from '../lib/acoes';
import { temRecorrentePendente } from '../lib/financeiro';
import { hojeCampo, lerValor, moeda } from '../lib/formato';
import type { DespesaRecorrente } from '../lib/tipos';

/** Lança os meses que faltam quando a gestão abre o Financeiro */
export function useLancarRecorrentes() {
  const { db, cliente, executar, permissoes, avisar } = useEstado();
  const tentou = useRef(false);
  const pendente = permissoes.gestao && temRecorrentePendente(db, hojeCampo());
  useEffect(() => {
    if (!pendente || tentou.current) return;
    tentou.current = true;
    void executar(() => gerarDespesasRecorrentes(cliente), 'Despesas recorrentes do mês lançadas.')
      .then((r) => { if (r !== true) avisar(r); });
  }, [pendente, cliente, executar, avisar]);
}

/** Campos e gravação de uma recorrente; descrição e valor vêm de quem usa, para não se perderem na troca de opção */
export function useCamposRecorrente({ item, descricao, setDescricao, valor, setValor }: {
  item?: DespesaRecorrente; descricao: string; setDescricao: (v: string) => void; valor: string; setValor: (v: string) => void;
}) {
  const { cliente, executar } = useEstado();
  const [dia, setDia] = useState(String(item?.dia ?? 5));
  const [mes, setMes] = useState(() => hojeCampo().slice(0, 7));
  const [ativa, setAtiva] = useState(item?.ativa ?? true);
  const numero = lerValor(valor);
  const numeroDia = Number(dia);

  return {
    validar: () => (!descricao.trim() ? 'Descreva a despesa.' : numero === null || numero <= 0 ? 'Informe um valor maior que zero.'
      : !Number.isInteger(numeroDia) || numeroDia < 1 || numeroDia > 31 ? 'Informe um dia entre 1 e 31.'
        : !item && !/^\d{4}-\d{2}$/.test(mes) ? 'Informe o mês de início.' : null),
    salvar: () => executar(() => salvarDespesaRecorrente(cliente, item?.id, {
      descricao: descricao.trim(), valor: numero!, dia: numeroDia, ativa, ...(item ? {} : { inicio: `${mes}-01` }),
    }), 'Despesa recorrente salva.'),
    campos: <>
      <Campo rotulo="Descrição" obrigatorio dica="Ex.: aluguel do galpão, internet.">
        {(id) => <input id={id} value={descricao} onChange={(e) => setDescricao(e.target.value)} required />}
      </Campo>
      <Linha>
        <Campo rotulo="Valor por mês (R$)" obrigatorio dica={item ? 'A mudança vale para os próximos lançamentos.' : undefined}>
          {(id) => <input id={id} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} required />}
        </Campo>
        <Campo rotulo="Dia do mês" obrigatorio dica="É lançada quando chega este dia.">
          {(id) => <input id={id} type="number" min={1} max={31} value={dia} onChange={(e) => setDia(e.target.value)} required />}
        </Campo>
      </Linha>
      {!item && <Campo rotulo="Começa em" obrigatorio dica="Escolher um mês passado lança também os meses anteriores.">
        {(id) => <input id={id} type="month" value={mes} onChange={(e) => setMes(e.target.value)} required />}
      </Campo>}
      {item && <Marcador texto="Ativa" marcado={ativa} onMudar={setAtiva} dica="Desmarque para parar de lançar. O que já foi lançado continua." />}
    </>,
  };
}

function FormRecorrente({ item, onFechar }: { item?: DespesaRecorrente; onFechar: () => void }) {
  const [descricao, setDescricao] = useState(item?.descricao ?? '');
  const [valor, setValor] = useState(item ? String(item.valor).replace('.', ',') : '');
  const recorrente = useCamposRecorrente({ item, descricao, setDescricao, valor, setValor });

  return (
    <Dialogo
      titulo={item ? 'Alterar despesa recorrente' : 'Nova despesa recorrente'}
      onFechar={onFechar} validar={recorrente.validar} onSalvar={recorrente.salvar}
    >
      {recorrente.campos}
    </Dialogo>
  );
}

export function DespesasRecorrentes({ valoresOcultos }: { valoresOcultos: boolean }) {
  const { db, cliente, executar, avisar } = useEstado();
  const [aExcluir, setAExcluir] = useState<DespesaRecorrente | null>(null);
  const [aberta, setAberta] = useState<{ item?: DespesaRecorrente } | null>(null);
  const itens = db.despesas_recorrentes;
  if (!itens) return null;
  const ordenadas = itens.filter((r) => !r.excluida).sort((a, b) => Number(b.ativa) - Number(a.ativa) || a.descricao.localeCompare(b.descricao));

  return (
    <section className="cartao financeiro-multas-cancelamento" aria-labelledby="recorrentes-titulo">
      <div className="financeiro-secao-topo">
        <div><h2 id="recorrentes-titulo">Despesas recorrentes</h2><p>Salários e outros gastos lançados todo mês.</p></div>
        <button type="button" className="botao pequeno primario" onClick={() => setAberta({})}><Icone nome="mais" tamanho={15} /> Nova recorrente</button>
      </div>
      {ordenadas.length > 0 && <ul className="financeiro-multas-lista">
        {ordenadas.map((r) => <li key={r.id}>
          <div>
            <button type="button" className="link-botao" onClick={() => setAberta({ item: r })} aria-label={`Editar ${r.descricao}`}>{r.descricao} <Icone nome="lapis" tamanho={14} /></button>
            <small>{r.ativa ? `Todo dia ${r.dia}` : 'Pausada'}</small>
          </div>
          <span className="acoes-linha">
            <strong className={valoresOcultos ? 'valor-financeiro-oculto' : undefined}>{moeda(r.valor)}</strong>
            <button type="button" className="icone-botao" onClick={() => setAExcluir(r)} aria-label={`Excluir ${r.descricao}`} title="Excluir">
              <Icone nome="lixeira" tamanho={16} />
            </button>
          </span>
        </li>)}
      </ul>}
      {aExcluir && <Confirmacao
        titulo="Excluir recorrente?"
        texto={`“${aExcluir.descricao}” não será mais lançada. O que já foi lançado continua nas despesas gerais.`}
        textoConfirmar="Excluir"
        onCancelar={() => setAExcluir(null)}
        onConfirmar={() => {
          setAExcluir(null);
          void executar(() => excluirDespesaRecorrente(cliente, aExcluir.id), 'Despesa recorrente excluída.')
            .then((r) => { if (r !== true) avisar(r); });
        }}
      />}
      {aberta && <FormRecorrente item={aberta.item} onFechar={() => setAberta(null)} />}
    </section>
  );
}
