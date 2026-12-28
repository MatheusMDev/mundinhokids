// Toque numa notificação com o app aberto: troca de tela sem recarregar a página.

import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useEstado } from '../lib/estado';

export function AbrirNotificacao() {
  const navegar = useNavigate();
  const { avisar } = useEstado();

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const ouvir = (e: MessageEvent) => {
      if (e.data?.tipo !== 'abrir') return;
      const destino = new URL(e.data.url, window.location.origin);
      if (destino.origin !== window.location.origin) return;
      // Sair da tela fecharia o formulário e perderia o que foi digitado
      if (document.querySelector('dialog[open]')) return avisar('Chegou uma notificação. Termine aqui e abra em Notificações.');
      navegar(destino.pathname + destino.search);
    };
    navigator.serviceWorker.addEventListener('message', ouvir);
    return () => navigator.serviceWorker.removeEventListener('message', ouvir);
  }, [navegar, avisar]);

  return null;
}
