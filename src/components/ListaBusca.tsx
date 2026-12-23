// Listas longas (contratante, local, profissional...) com um campo para digitar.

import { useEffect, useRef, useState } from 'react';
import { semAcentos } from '../lib/formato';
import { mostrarLista } from '../lib/rolagem';

export interface OpcaoBusca { valor: string; texto: string; desativada?: boolean }

/** Campo de digitação e opções filtradas, para colocar dentro de um menu aberto */
export function OpcoesComBusca({ rotulo, opcoes, valor, onEscolher, onFechar }: {
  rotulo: string; opcoes: OpcaoBusca[]; valor: string; onEscolher: (valor: string) => void; onFechar: () => void;
}) {
  const [busca, setBusca] = useState('');
  const termo = semAcentos(busca.trim());
  const visiveis = termo ? opcoes.filter((o) => o.valor && semAcentos(o.texto).includes(termo)) : opcoes;

  return (
    <>
      <input
        type="search" className="seletor-multiplo-busca" value={busca} autoFocus
        placeholder="Digite para buscar" aria-label={`Buscar em ${rotulo.toLowerCase()}`}
        onChange={(evento) => setBusca(evento.target.value)}
        onKeyDown={(evento) => {
          // Enter escolhe o primeiro resultado, sem salvar o formulário; Esc fecha só a lista
          if (evento.key === 'Enter') {
            evento.preventDefault();
            const primeiro = termo ? visiveis.find((o) => !o.desativada) : undefined;
            if (primeiro) onEscolher(primeiro.valor);
          }
          if (evento.key === 'Escape') { evento.preventDefault(); onFechar(); }
        }}
      />
      {!visiveis.length && <small className="suave">Nada encontrado.</small>}
      {visiveis.map((o) => (
        <button
          key={o.valor} type="button" role="option" aria-selected={o.valor === valor} disabled={o.desativada}
          className={o.valor === valor ? 'selecionado' : ''} onClick={() => onEscolher(o.valor)}
        >
          {o.texto}
        </button>
      ))}
    </>
  );
}

/** Substitui o <select> quando a lista é longa */
export function SeletorBusca({ id, rotulo, valor, opcoes, onMudar, disabled }: {
  id: string; rotulo: string; valor: string; opcoes: OpcaoBusca[]; onMudar: (valor: string) => void; disabled?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const selecionado = (opcoes.find((o) => o.valor === valor) ?? opcoes[0])?.texto;

  useEffect(() => {
    const fechar = (evento: MouseEvent) => { if (!ref.current?.contains(evento.target as Node)) setAberto(false); };
    document.addEventListener('mousedown', fechar);
    return () => document.removeEventListener('mousedown', fechar);
  }, []);

  return (
    <div ref={ref} className={`seletor-multiplo seletor-busca${aberto ? ' aberto' : ''}`}>
      <button
        id={id} type="button" className="seletor-multiplo-botao" aria-haspopup="listbox" aria-expanded={aberto} disabled={disabled}
        onClick={() => setAberto((atual) => !atual)}
      >
        <span>{selecionado}</span><i aria-hidden="true" />
      </button>
      {aberto && !disabled && (
        <div ref={mostrarLista} className="seletor-multiplo-menu" role="listbox" aria-label={rotulo}>
          <OpcoesComBusca
            rotulo={rotulo} opcoes={opcoes} valor={valor} onFechar={() => setAberto(false)}
            onEscolher={(v) => { onMudar(v); setAberto(false); }}
          />
        </div>
      )}
    </div>
  );
}
