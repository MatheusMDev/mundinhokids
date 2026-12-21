import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icone } from './Icone';
import { useEstado } from '../lib/estado';
import { inscricaoPushRegistrada, removerInscricaoPush, salvarInscricaoPush, salvarPreferenciasNotificacao } from '../lib/acoes';
import type { Notificacao } from '../lib/tipos';
import { prepararSom, tocarSomNotificacao } from '../lib/som';

export const TIPOS_EQUIPE: { tipo: Notificacao['tipo']; titulo: string; texto: string }[] = [
  { tipo: 'escalado', titulo: 'Nova escala', texto: 'Quando você entrar na equipe de um evento.' },
  { tipo: 'alterado', titulo: 'Evento alterado', texto: 'Quando a data ou os dados de um evento mudarem.' },
  { tipo: 'cancelado', titulo: 'Evento cancelado', texto: 'Quando um evento da sua agenda for cancelado.' },
  { tipo: 'removido', titulo: 'Saída da escala', texto: 'Quando você for retirado de um evento.' },
  { tipo: 'substituicao', titulo: 'Troca de artista', texto: 'Quando houver uma troca envolvendo você.' },
  { tipo: 'lembrete', titulo: 'Lembrete', texto: 'Antes do início de um evento da sua agenda.' },
];

const TIPOS_GESTAO: { tipo: Notificacao['tipo']; titulo: string; texto: string }[] = [
  { tipo: 'despesa_aprovacao', titulo: 'Despesas para aprovar', texto: 'Quando uma despesa ultrapassar o limite configurado.' },
  { tipo: 'evento_gestao', titulo: 'Mudanças em eventos', texto: 'Quando um evento for cancelado, remarcado ou mudar de local.' },
  { tipo: 'pendencia_operacional', titulo: 'Pendências de equipe', texto: 'Quando um evento próximo estiver sem equipe escalada.' },
  { tipo: 'resumo_diario', titulo: 'Resumo diário', texto: 'Uma visão diária dos eventos previstos para a semana.' },
];

/** Para quem cuida das fantasias (perfil Fantasias ou função Fantasias no cadastro) */
const TIPOS_FANTASIAS: { tipo: Notificacao['tipo']; titulo: string; texto: string }[] = [
  { tipo: 'conferencia_fantasias', titulo: 'Conferir fantasias', texto: 'Quando uma festa terminar com fantasias para conferir.' },
];

export const TIPOS_GESTAO_IDS = new Set(TIPOS_GESTAO.map(({ tipo }) => tipo));
const CHAVE_VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

/** Chave pública VAPID válida: 65 bytes, começando em 0x04 (ponto P-256 sem compressão). */
function chaveVapidValida(chave: string) {
  try {
    const limpa = chave.trim();
    const preenchida = `${limpa}${'='.repeat((4 - (limpa.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(preenchida), (caractere) => caractere.charCodeAt(0));
    return bytes.length === 65 && bytes[0] === 4 ? bytes : null;
  } catch {
    return null;
  }
}

export function PreferenciasNotificacao() {
  const { db, usuario, papeis, cliente, executar } = useEstado();
  const tipos = [
    ...TIPOS_EQUIPE,
    ...(papeis.has('fantasias') ? TIPOS_FANTASIAS : []),
    ...(usuario.perfil === 'diretora' || usuario.perfil === 'gerente' ? TIPOS_GESTAO : []),
  ];
  const [preferencias, setPreferencias] = useState<Record<Notificacao['tipo'], boolean>>(() =>
    Object.fromEntries(tipos.map(({ tipo }) => [tipo, db.notificacao_preferencias.find((p) => p.tipo === tipo)?.ativa ?? true])) as Record<Notificacao['tipo'], boolean>,
  );
  const [salvando, setSalvando] = useState(false);
  const [pushStatus, setPushStatus] = useState<'inativo' | 'ativo' | 'indisponivel' | 'erro'>('inativo');
  const [mensagem, setMensagem] = useState('');

  useEffect(() => {
    const verificarInscricao = async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) return setPushStatus('indisponivel');
      try {
        const registro = await navigator.serviceWorker.ready;
        const atual = await registro.pushManager.getSubscription();
        if (!atual) return;
        // O navegador pode ter a inscrição sem o servidor conhecer (falha ao salvar, ou aparelho usado em outra conta)
        try {
          if (!(await inscricaoPushRegistrada(cliente, atual.endpoint))) await salvarInscricaoPush(cliente, atual.toJSON());
          setPushStatus('ativo');
        } catch {
          setPushStatus('inativo');
          setMensagem('Este aparelho não está registrado para o seu login (pode estar ligado a outra conta). Toque em Ativar para registrar de novo.');
        }
      } catch {
        setPushStatus('erro');
      }
    };
    void verificarInscricao();
  }, []);

  const rotuloPush = pushStatus === 'ativo' ? 'Ativado neste dispositivo' : pushStatus === 'indisponivel' ? 'Indisponível neste navegador' : 'Não ativado';

  async function salvar() {
    setSalvando(true);
    const resultado = await executar(() => salvarPreferenciasNotificacao(cliente, usuario.id, tipos.map(({ tipo }) => ({ tipo, ativa: preferencias[tipo] }))), 'Preferências salvas.');
    setSalvando(false);
    if (resultado !== true) setMensagem(resultado);
  }

  async function ativarPush() {
    if (!CHAVE_VAPID) return setMensagem('O Web Push ainda não foi configurado no ambiente.');
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushStatus('indisponivel');
      return setMensagem('Este navegador não oferece notificações desktop.');
    }
    try {
      const permissao = await Notification.requestPermission();
      if (permissao !== 'granted') return setMensagem('Permissão não concedida. Você ainda pode consultar a central.');
      const chave = chaveVapidValida(CHAVE_VAPID);
      if (!chave) return setMensagem('A chave de notificações do sistema está inválida. Avise quem cuida do sistema.');
      await navigator.serviceWorker.register('/sw.js');
      // O subscribe só funciona depois que o service worker está ativo
      const registro = await navigator.serviceWorker.ready;
      // Começa do zero: uma inscrição antiga pode estar ligada a outra conta e travar o salvamento
      const antiga = await registro.pushManager.getSubscription();
      if (antiga) {
        await removerInscricaoPush(cliente, antiga.endpoint).catch(() => undefined);
        await antiga.unsubscribe();
      }
      const inscricao = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
      await salvarInscricaoPush(cliente, inscricao.toJSON());
      setPushStatus('ativo');
      setMensagem('Notificações desktop ativadas.');
    } catch (erro) {
      setPushStatus('erro');
      setMensagem(erro instanceof Error ? erro.message : 'Não foi possível ativar as notificações.');
    }
  }

  return (
    <section className="cartao conta-notificacoes" id="notificacoes">
      <div className="cartao-topo">
        <div><h2>Notificações</h2><p className="suave">Escolha como receber avisos e quais eventos merecem sua atenção.</p></div>
        <span className="selo neutro">Preferências pessoais</span>
      </div>
      <div className="conta-notificacoes-dispositivo">
        <div>
          <strong>Receber no dispositivo</strong>
          <small>{rotuloPush}</small>
          <small className="conta-notificacoes-dica">A central de avisos continua funcionando mesmo sem autorização do navegador.</small>
        </div>
        <div className="acoes-linha">
          <button type="button" className="botao primario pequeno" onClick={() => void ativarPush()} disabled={pushStatus === 'indisponivel' || pushStatus === 'ativo'}>
            <Icone nome="sino" /> {pushStatus === 'ativo' ? 'Ativado' : 'Ativar'}
          </button>
          <button type="button" className="botao pequeno" onClick={() => { prepararSom(); tocarSomNotificacao(); }}>Testar som</button>
        </div>
      </div>
      <div className="preferencias-notificacao">
        {tipos.map(({ tipo, titulo, texto }) => (
          <label key={tipo} className="preferencia-notificacao">
            <span><strong>{titulo}</strong><small>{texto}</small></span>
            <input type="checkbox" checked={preferencias[tipo]} onChange={(e) => setPreferencias((atual) => ({ ...atual, [tipo]: e.target.checked }))} />
          </label>
        ))}
      </div>
      <div className="conta-notificacoes-rodape">
        {mensagem && <p className="notificacao-feedback" role="status">{mensagem}</p>}
        <button type="button" className="botao primario" onClick={() => void salvar()} disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar preferências'}</button>
      </div>
      <Link className="conta-notificacoes-central" to="/notificacoes">Ir para a central de notificações <Icone nome="direita" tamanho={14} /></Link>
    </section>
  );
}
