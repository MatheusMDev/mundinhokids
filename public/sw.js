self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (evento) => evento.waitUntil(self.clients.claim()));

self.addEventListener('push', (evento) => {
  const dados = evento.data?.json() ?? { title: 'Mundinho Kids', body: 'Você tem uma nova notificação.' };
  evento.waitUntil(self.registration.showNotification(dados.title, {
    body: dados.body,
    icon: '/logo.png',
    badge: '/logo.png',
    tag: dados.tag ?? 'mundinho-kids',
    renotify: true,
    silent: false,
    vibrate: [100, 50, 100],
    data: { url: dados.url ?? '/notificacoes' },
  }));
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  evento.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientes) => {
    const cliente = clientes.find((item) => 'focus' in item);
    // Com o app aberto, ele mesmo troca de tela: navegar daqui recarregaria a página
    if (cliente) return cliente.focus().then(() => cliente.postMessage({ tipo: 'abrir', url: evento.notification.data.url }));
    return self.clients.openWindow(evento.notification.data.url);
  }));
});
