import { Link } from 'react-router-dom';
import { Icone } from './Icone';
import type { movimentacoes } from '../lib/financeiro';
import { dataLongaDaChave, moeda } from '../lib/formato';

interface Props {
  movimento: ReturnType<typeof movimentacoes>;
  valoresOcultos: boolean;
  onExportar: () => void;
  voltarPara: string;
}

export function Movimentacoes({ movimento, valoresOcultos, onExportar, voltarPara }: Props) {
  const oculto = valoresOcultos ? 'valor-financeiro-oculto' : '';
  return (
    <section className="financeiro-secao" id="financeiro-lista" aria-labelledby="financeiro-titulo">
      <div className="financeiro-secao-topo">
        <div><h2 id="financeiro-titulo">Movimentações</h2><p>O que entrou e saiu no período, dia a dia.</p></div>
        <div className="financeiro-lista-acoes">
          <button type="button" className="botao pequeno primario" onClick={onExportar}><Icone nome="arquivo" tamanho={15} /> Exportar Excel</button>
        </div>
      </div>
      <dl className="movimento-totais">
        <div><dt>Entrou</dt><dd className={`ok-texto ${oculto}`}>{moeda(movimento.entrou)}</dd></div>
        <div><dt>Saiu</dt><dd className={oculto}>{moeda(movimento.saiu)}</dd></div>
        <div><dt>Saldo</dt><dd className={oculto}>{moeda(movimento.saldo)}</dd></div>
      </dl>
      {!movimento.dias.length && <div className="cartao"><p className="suave">Nada entrou nem saiu neste período.</p></div>}
      {movimento.dias.map((dia) => (
        <div className="cartao movimento-dia" key={dia.data}>
          <div className="movimento-dia-topo">
            <h3>{dataLongaDaChave(dia.data)} de {dia.data.slice(0, 4)}</h3>
            <span>saldo do dia <strong className={oculto}>{moeda(dia.saldo)}</strong></span>
          </div>
          <ul className="movimento-lista">
            {[...dia.entradas, ...dia.saidas].map((i) => <li key={i.grupo + i.id}>
              <div>
                {i.eventoId ? <Link to={`/eventos/${i.eventoId}`} state={{ voltarPara }}>{i.titulo}</Link> : <strong>{i.titulo}</strong>}
                <small>{[i.grupo, i.detalhe].filter(Boolean).join(' · ')}</small>
              </div>
              <strong className={`${i.grupo === 'Recebimento' ? 'ok-texto' : ''} ${oculto}`}>{i.grupo === 'Recebimento' ? '+' : '−'} {moeda(i.valor)}</strong>
            </li>)}
          </ul>
        </div>
      ))}
    </section>
  );
}
