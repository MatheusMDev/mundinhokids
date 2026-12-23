import type { Intervalo, Periodo } from '../lib/financeiro';
import { dataLongaDaChave, somarDias } from '../lib/formato';
import { Icone } from './Icone';
import { SeletorData } from './Formulario';

const OPCOES: [Periodo, string][] = [['mes', 'Este mês'], ['anterior', 'Mês passado'], ['dia', 'Dia'], ['intervalo', 'Período'], ['tudo', 'Tudo']];
const curta = (chave: string) => chave.split('-').reverse().join('/');

export function FiltroPeriodo({ periodo, intervalo, onMudar }: {
  periodo: Periodo; intervalo: Intervalo | null;
  onMudar: (periodo: Periodo, de?: string, ate?: string) => void;
}) {
  // A chave recria o seletor quando a data muda, para o calendário abrir no mês certo
  const campo = (rotulo: string, valor: string, mudar: (v: string) => void) => (
    <SeletorData key={`${rotulo}-${valor}`} rotulo={rotulo} valor={valor} onMudar={mudar} obrigatoria />
  );
  return (
    <section className="periodo" aria-label="Período">
      <div className="periodo-barra">
        <div className="periodo-opcoes">
          {OPCOES.map(([valor, nome]) => (
            <button key={valor} type="button" aria-pressed={valor === periodo} onClick={() => onMudar(valor)}>{nome}</button>
          ))}
        </div>
        {periodo === 'dia' && intervalo && <div className="periodo-datas">
          <button type="button" className="icone-botao" onClick={() => onMudar('dia', somarDias(intervalo.de, -1))} aria-label="Dia anterior"><Icone nome="esquerda" /></button>
          {campo('Dia', intervalo.de, (v) => onMudar('dia', v))}
          <button type="button" className="icone-botao" onClick={() => onMudar('dia', somarDias(intervalo.de, 1))} aria-label="Próximo dia"><Icone nome="direita" /></button>
        </div>}
        {periodo === 'intervalo' && intervalo && <div className="periodo-datas">
          {campo('De', intervalo.de, (v) => onMudar('intervalo', v, intervalo.ate < v ? v : intervalo.ate))}
          {campo('Até', intervalo.ate, (v) => onMudar('intervalo', intervalo.de > v ? v : intervalo.de, v))}
        </div>}
      </div>
      <p>{!intervalo ? 'Mostrando todas as datas'
        : intervalo.de === intervalo.ate ? `Mostrando ${dataLongaDaChave(intervalo.de).toLowerCase()} de ${intervalo.de.slice(0, 4)}`
          : `Mostrando de ${curta(intervalo.de)} a ${curta(intervalo.ate)}`}</p>
    </section>
  );
}
