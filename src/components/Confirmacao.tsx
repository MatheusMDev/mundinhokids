// Pergunta de "tem certeza?" no visual do sistema, no lugar do window.confirm.

import { useEffect, useId, useRef } from 'react';

export function Confirmacao({ titulo, texto, textoConfirmar, textoCancelar = 'Voltar', onConfirmar, onCancelar }: {
  titulo: string; texto: string; textoConfirmar: string; textoCancelar?: string;
  onConfirmar: () => void; onCancelar: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const idTexto = useId();

  // O foco inicial cai no primeiro botão, o que não descarta nada
  useEffect(() => {
    const dialogo = ref.current;
    if (dialogo && !dialogo.open) dialogo.showModal();
    return () => dialogo?.close();
  }, []);

  return (
    <dialog
      ref={ref} className="dialogo confirmacao" role="alertdialog" aria-labelledby={idTitulo} aria-describedby={idTexto}
      // Pode abrir por cima de outra janela: o Esc não pode chegar nela
      onCancel={(e) => { e.preventDefault(); e.stopPropagation(); onCancelar(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancelar(); } }}
    >
      <div className="confirmacao-corpo">
        <h2 id={idTitulo}>{titulo}</h2>
        <p id={idTexto} className="suave">{texto}</p>
      </div>
      <footer className="dialogo-rodape">
        <button type="button" className="botao" onClick={onCancelar}>{textoCancelar}</button>
        <button type="button" className="botao perigo" onClick={onConfirmar}>{textoConfirmar}</button>
      </footer>
    </dialog>
  );
}
