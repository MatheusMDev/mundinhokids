// Anota no banco quando o app abre do zero, quando a busca falha e quando a tela quebra,
// para entender reclamações de "caiu" ou "recarregou sozinho". Nada do que se digita vai junto.
// Sem internet, fica guardado no aparelho e segue na próxima busca que der certo.

import { supabase } from './supabase';

const FILA = 'mk-registros';
const FORMULARIO = 'mk-formulario';
const MAXIMO = 20;

interface Registro { tipo: string; detalhe: Record<string, unknown> }

function ler(chave: string): string | null {
  try { return localStorage.getItem(chave); } catch { return null; }
}

function guardar(chave: string, valor: string | null) {
  try {
    if (valor === null) localStorage.removeItem(chave);
    else localStorage.setItem(chave, valor);
  } catch { /* aparelho sem armazenamento: segue sem registro */ }
}

// Lido antes de qualquer janela abrir: se sobrou, a página morreu com um formulário aberto
const formularioAntes = ler(FORMULARIO);
let abriu = false;
let enviando = false;

const fila = (): Registro[] => {
  try { return JSON.parse(ler(FILA) ?? '[]') as Registro[]; } catch { return []; }
};

export function marcarFormulario(aberto: boolean) {
  guardar(FORMULARIO, aberto ? window.location.pathname : null);
}

export async function enviarRegistros() {
  if (!supabase || enviando) return;
  enviando = true;
  try {
    for (let atual = fila()[0]; atual; atual = fila()[0]) {
      const { error } = await supabase.rpc('registrar_app', {
        p_tipo: atual.tipo, p_detalhe: atual.detalhe, p_aparelho: navigator.userAgent,
      });
      // Sem a função no banco (migração não aplicada), não adianta guardar
      if (error && error.code !== 'PGRST202') break;
      guardar(FILA, JSON.stringify(fila().slice(1)));
    }
  } catch { /* tenta de novo depois */ } finally {
    enviando = false;
  }
}

export function registrar(tipo: string, detalhe: Record<string, unknown> = {}) {
  const registro = { tipo, detalhe: { ...detalhe, quando: new Date().toISOString(), pagina: window.location.pathname } };
  guardar(FILA, JSON.stringify([...fila(), registro].slice(-MAXIMO)));
  void enviarRegistros();
}

/** Uma vez por carregamento da página, já com o login feito */
export function registrarAbertura() {
  if (abriu) return;
  abriu = true;
  const navegacao = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  registrar('abriu', {
    como: navegacao?.type ?? null,
    descartada: (document as Document & { wasDiscarded?: boolean }).wasDiscarded ?? null,
    formulario_perdido: formularioAntes,
  });
}
