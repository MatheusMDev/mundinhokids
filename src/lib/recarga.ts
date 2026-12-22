// Controla a recarga da base: uma busca por vez e, quando o servidor falha,
// intervalos cada vez maiores entre as tentativas automáticas.

export const ESPERA_INICIAL_MS = 30_000;
export const ESPERA_MAXIMA_MS = 5 * 60_000;
export const LIMITE_BUSCA_MS = 3 * 60_000;

interface Opcoes<T> {
  buscar: () => Promise<T>;
  aplicar: (resultado: T) => void;
  falhar: (erro: unknown) => void;
  agora?: () => number;
  limiteMs?: number;
}

export function criarRecarga<T>({ buscar, aplicar, falhar, agora = Date.now, limiteMs = LIMITE_BUSCA_MS }: Opcoes<T>) {
  let emAndamento: Promise<void> | null = null;
  let pendente = false;
  let cancelada = false;
  let falhas = 0;
  let liberadaEm = 0;

  // Uma conexão que nunca responde não pode travar as próximas recargas
  const buscarComLimite = () => new Promise<T>((resolver, rejeitar) => {
    const limite = setTimeout(() => rejeitar(new Error('O servidor demorou demais para responder.')), limiteMs);
    buscar().then(resolver, rejeitar).finally(() => clearTimeout(limite));
  });

  async function rodar() {
    do {
      pendente = false;
      try {
        const resultado = await buscarComLimite();
        if (cancelada) return;
        falhas = 0;
        liberadaEm = 0;
        aplicar(resultado);
      } catch (erro) {
        if (cancelada) return;
        liberadaEm = agora() + Math.min(ESPERA_INICIAL_MS * 2 ** falhas, ESPERA_MAXIMA_MS);
        falhas++;
        falhar(erro);
      }
    } while (pendente && !cancelada);
  }

  /**
   * Busca já (depois de gravar, ou no "Tentar de novo"). Com uma busca em curso,
   * agenda mais uma para o final, porque a atual pode não ter visto a mudança.
   */
  function buscarAgora(): Promise<void> {
    if (emAndamento) pendente = true;
    else emAndamento = rodar().finally(() => { emAndamento = null; });
    return emAndamento;
  }

  return {
    buscarAgora,
    /** Há dado novo no banco (notificação em tempo real): respeita a espera após falha. */
    avisoDeNovidade() {
      if (agora() >= liberadaEm) void buscarAgora();
    },
    /** Relógio e volta para a aba: não enfileira nada atrás de uma busca em curso. */
    periodica() {
      if (!emAndamento && agora() >= liberadaEm) void buscarAgora();
    },
    /** Saiu ou trocou de login: o que ainda chegar é descartado. */
    cancelar() { cancelada = true; },
  };
}

export type Recarga = ReturnType<typeof criarRecarga>;
