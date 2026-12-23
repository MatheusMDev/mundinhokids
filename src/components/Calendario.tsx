import { Fragment, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icone } from './Icone';
import { chaveDe, dataLongaDaChave, diaSemanaDaChave, DIAS_CURTOS, hora, mesAno, somarDias } from '../lib/formato';
import { ROTULO_SITUACAO } from '../lib/consultas';
import type { Evento } from '../lib/tipos';

export interface Mes { ano: number; mes: number }

export const mesSeguinte = ({ ano, mes }: Mes, passo: number): Mes => {
  const total = ano * 12 + (mes - 1) + passo;
  return { ano: Math.floor(total / 12), mes: (total % 12) + 1 };
};

/** Dias exibidos no mês: começa no domingo e completa as semanas */
export function diasDoMes({ ano, mes }: Mes): { chave: string; dia: number; doMes: boolean }[] {
  const primeiro = chaveDe(ano, mes, 1);
  const diaSemana = new Date(Date.UTC(ano, mes - 1, 1)).getUTCDay();
  const totalDias = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const semanas = Math.ceil((diaSemana + totalDias) / 7);
  return Array.from({ length: semanas * 7 }, (_, i) => {
    const chave = somarDias(primeiro, i - diaSemana);
    const [, m, d] = chave.split('-').map(Number);
    return { chave, dia: d, doMes: m === mes };
  });
}

/** Os sete dias (domingo a sábado) da semana em que o dia cai */
export function diasDaSemana(chave: string): string[] {
  const domingo = somarDias(chave, -diaSemanaDaChave(chave));
  return Array.from({ length: 7 }, (_, i) => somarDias(domingo, i));
}

/** "20 – 26 dez 2026" ou "27 dez – 2 jan 2027" */
function tituloDaSemana(dias: string[]): string {
  const [de, ate] = [dias[0], dias[6]].map((chave) => {
    const [ano, mes, dia] = chave.split('-').map(Number);
    return { ano, dia, mes: mesAno(ano, mes).slice(0, 3).toLowerCase() };
  });
  return `${de.dia}${de.mes === ate.mes ? '' : ` ${de.mes}`} – ${ate.dia} ${ate.mes} ${ate.ano}`;
}

export type Visao = 'mes' | 'semana' | 'dia';
const NOMES_VISAO: Record<Visao, string> = { mes: 'Mês', semana: 'Semana', dia: 'Dia' };

export function SeletorVisao<V extends Visao>({ opcoes, valor, onMudar }: { opcoes: V[]; valor: V; onMudar: (v: V) => void }) {
  return (
    <div className="cal-visoes" role="group" aria-label="Visão do calendário">
      {opcoes.map((v) => <button key={v} type="button" aria-pressed={v === valor} onClick={() => onMudar(v)}>{NOMES_VISAO[v]}</button>)}
    </div>
  );
}

function TopoMes({ mes, onMudar }: { mes: Mes; onMudar: (m: Mes) => void }) {
  return (
    <>
      <button type="button" className="icone-botao" onClick={() => onMudar(mesSeguinte(mes, -1))} aria-label="Mês anterior">
        <Icone nome="esquerda" />
      </button>
      <h2>{mesAno(mes.ano, mes.mes)}</h2>
      <button type="button" className="icone-botao" onClick={() => onMudar(mesSeguinte(mes, 1))} aria-label="Próximo mês">
        <Icone nome="direita" />
      </button>
    </>
  );
}

interface Props {
  mes: Mes;
  onMudar: (m: Mes) => void;
  hoje: string;
  eventosPorDia: Map<string, Evento[]>;
}

interface PropsCompleto extends Props {
  /** Linha extra de cada evento na visão do dia */
  detalhe?: (evento: Evento) => ReactNode;
  /** Para onde o "Voltar" do evento leva */
  voltarPara?: string;
}

/** Calendário do computador, com as visões de mês, semana e dia */
export function CalendarioMes({ mes, onMudar, hoje, eventosPorDia, detalhe, voltarPara = '/' }: PropsCompleto) {
  const [visao, setVisao] = useState<Visao>('mes');
  const [referencia, setReferencia] = useState(hoje);
  const semana = diasDaSemana(referencia);

  const irPara = (chave: string) => {
    const [ano, m] = chave.split('-').map(Number);
    setReferencia(chave);
    onMudar({ ano, mes: m });
  };
  const trocarVisao = (nova: Visao) => {
    // Vindo do mês, abre em hoje se ele estiver na tela; senão, no dia 1
    if (visao === 'mes' && nova !== 'mes') {
      const prefixo = chaveDe(mes.ano, mes.mes, 1).slice(0, 7);
      setReferencia(hoje.startsWith(prefixo) ? hoje : `${prefixo}-01`);
    }
    setVisao(nova);
  };
  const passo = visao === 'semana' ? 7 : 1;
  const nome = visao === 'semana' ? 'Semana' : 'Dia';
  const doDia = eventosPorDia.get(referencia) ?? [];

  return (
    <section className="cartao" aria-label="Calendário de eventos">
      <div className="cal-topo">
        {visao === 'mes' ? <TopoMes mes={mes} onMudar={onMudar} /> : <>
          <button type="button" className="icone-botao" onClick={() => irPara(somarDias(referencia, -passo))} aria-label={`${nome} anterior`}>
            <Icone nome="esquerda" />
          </button>
          <h2>{visao === 'semana' ? tituloDaSemana(semana) : dataLongaDaChave(referencia)}</h2>
          <button type="button" className="icone-botao" onClick={() => irPara(somarDias(referencia, passo))} aria-label={`Próxim${visao === 'semana' ? 'a semana' : 'o dia'}`}>
            <Icone nome="direita" />
          </button>
        </>}
        <SeletorVisao opcoes={['mes', 'semana', 'dia']} valor={visao} onMudar={trocarVisao} />
        <div className="legenda">
          <span><i style={{ background: 'var(--marca)' }} /> Confirmado</span>
          <span><i style={{ background: 'var(--laranja)' }} /> Agendado</span>
          <span><i style={{ background: 'var(--texto-fraco)' }} /> Realizado</span>
        </div>
      </div>
      {visao === 'mes' && <div className="cal-grade">
        {DIAS_CURTOS.map((d) => <div key={d} className="cal-semana">{d}</div>)}
        {diasDoMes(mes).map(({ chave, dia, doMes }) => (
          <div key={chave} className={`cal-dia${doMes ? '' : ' fora'}${chave === hoje ? ' hoje' : ''}`}>
            <span className="cal-num">{dia}</span>
            {doMes && (eventosPorDia.get(chave) ?? []).map((e) => (
              <Link key={e.id} to={`/eventos/${e.id}`} className={`chip ${e.situacao}`} title={`${hora(e.inicio)} · ${e.titulo}`}>
                {hora(e.inicio)} · {e.titulo}
              </Link>
            ))}
          </div>
        ))}
      </div>}
      {visao === 'semana' && <div className="cal-grade semana">
        {semana.map((chave, i) => (
          <div key={chave} className={`cal-dia${chave === hoje ? ' hoje' : ''}`}>
            <button type="button" className="cal-abrir-dia" onClick={() => { setReferencia(chave); setVisao('dia'); }} aria-label={`Ver ${dataLongaDaChave(chave)}`}>
              <span className="cal-semana">{DIAS_CURTOS[i]}</span>
              <span className="cal-num">{Number(chave.slice(8))}</span>
            </button>
            {(eventosPorDia.get(chave) ?? []).map((e) => (
              <Link key={e.id} to={`/eventos/${e.id}`} state={{ voltarPara }} className={`chip ${e.situacao}`} title={e.titulo}>
                <strong>{hora(e.inicio)}–{hora(e.fim)}</strong> {e.titulo}
              </Link>
            ))}
          </div>
        ))}
      </div>}
      {visao === 'dia' && (doDia.length ? doDia.map((e) => (
        <Link key={e.id} to={`/eventos/${e.id}`} state={{ voltarPara }} className="evento-linha">
          <span className={`evento-hora ${e.situacao}`}>{hora(e.inicio)}</span>
          <span>
            <strong>{e.titulo}</strong>
            <small>Até {hora(e.fim)}{detalhe && <> · {detalhe(e)}</>}</small>
            <span className={`selo ${e.situacao}`}>{ROTULO_SITUACAO[e.situacao]}</span>
          </span>
        </Link>
      )) : <div className="vazio">Nenhum evento neste dia.</div>)}
    </section>
  );
}

interface PropsCelular extends Props {
  selecionado: string;
  onSelecionar: (chave: string) => void;
  renderEvento: (evento: Evento) => ReactNode;
}

/** Calendário do celular: a grade só aparece no mês; semana e dia mostram o período e a lista */
export function CalendarioCelular({ mes, onMudar, hoje, eventosPorDia, selecionado, onSelecionar, renderEvento }: PropsCelular) {
  const [visao, setVisao] = useState<Visao>('mes');
  const semana = diasDaSemana(selecionado);
  const passo = visao === 'semana' ? 7 : 1;
  const nome = visao === 'semana' ? 'Semana' : 'Dia';

  const irPara = (chave: string) => {
    const [ano, m] = chave.split('-').map(Number);
    onSelecionar(chave);
    onMudar({ ano, mes: m });
  };
  const trocarVisao = (nova: Visao) => {
    // Se o mês foi trocado sem escolher um dia, a semana e o dia abrem no mês que está na tela
    const prefixo = chaveDe(mes.ano, mes.mes, 1).slice(0, 7);
    if (visao === 'mes' && nova !== 'mes' && !selecionado.startsWith(prefixo)) {
      onSelecionar(hoje.startsWith(prefixo) ? hoje : `${prefixo}-01`);
    }
    setVisao(nova);
  };
  const botaoDia = (chave: string, dia: number, doMes: boolean) => {
    const eventos = doMes ? eventosPorDia.get(chave) ?? [] : [];
    const classes = ['dia-mini', doMes ? '' : 'fora', chave === hoje ? 'hoje' : '', chave === selecionado ? 'selecionado' : '']
      .filter(Boolean).join(' ');
    return (
      <button
        key={chave} type="button" className={classes} onClick={() => onSelecionar(chave)}
        aria-pressed={chave === selecionado}
        aria-label={`${dia}${eventos.length ? `, ${eventos.length} evento${eventos.length > 1 ? 's' : ''}` : ''}`}
      >
        {dia}
        {eventos.length > 0 && (
          <span className="pontos">{eventos.slice(0, 3).map((e) => <i key={e.id} className={e.situacao} />)}</span>
        )}
      </button>
    );
  };
  const dias = visao === 'semana' ? semana.filter((chave) => eventosPorDia.get(chave)?.length) : [selecionado];

  return (
    <>
      <SeletorVisao opcoes={['mes', 'semana', 'dia']} valor={visao} onMudar={trocarVisao} />
      <section className="cartao mini-cal" aria-label="Calendário">
        <div className="cal-topo">
          {visao === 'mes' ? <TopoMes mes={mes} onMudar={onMudar} /> : <>
            <button type="button" className="icone-botao" onClick={() => irPara(somarDias(selecionado, -passo))} aria-label={`${nome} anterior`}>
              <Icone nome="esquerda" />
            </button>
            <h2>{visao === 'semana' ? tituloDaSemana(semana) : dataLongaDaChave(selecionado)}</h2>
            <button type="button" className="icone-botao" onClick={() => irPara(somarDias(selecionado, passo))} aria-label={`Próxim${visao === 'semana' ? 'a semana' : 'o dia'}`}>
              <Icone nome="direita" />
            </button>
          </>}
        </div>
        {visao === 'mes' && <div className="mini-grade">
          {DIAS_CURTOS.map((d) => <div key={d} className="cal-semana">{d.charAt(0).toUpperCase()}</div>)}
          {diasDoMes(mes).map(({ chave, dia, doMes }) => botaoDia(chave, dia, doMes))}
        </div>}
      </section>
      {dias.map((chave) => (
        <Fragment key={chave}>
          {visao !== 'dia' && <h2 className="secao-titulo">{dataLongaDaChave(chave)}</h2>}
          {eventosPorDia.get(chave)?.map((e) => <Fragment key={e.id}>{renderEvento(e)}</Fragment>)
            ?? <div className="vazio">Nenhum evento neste dia.</div>}
        </Fragment>
      ))}
      {!dias.length && <div className="vazio">Nenhum evento nesta semana.</div>}
    </>
  );
}
