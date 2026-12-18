// Service worker de JT Factory: solo avisos al celular. Sin caché ni modo sin conexión.
self.addEventListener('push', (evento) => {
  let a = {};
  try { a = evento.data ? evento.data.json() : {}; } catch { a = {}; }
  const titulo = a.titulo || 'JT Factory';
  evento.waitUntil(self.registration.showNotification(titulo, {
    body: a.cuerpo || 'Te espera una decisión.',
    tag: a.decisionId || 'jt-factory',
    data: { url: a.decisionId ? '/?decision=' + encodeURIComponent(a.decisionId) : '/' },
    icon: '/iconos/icono-192.png',
  }));
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const url = (evento.notification.data && evento.notification.data.url) || '/';
  evento.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const abierta = ventanas.find((v) => new URL(v.url).origin === self.location.origin);
    if (abierta) {
      await abierta.focus();
      return abierta.navigate(url);
    }
    return self.clients.openWindow(url);
  })());
});
