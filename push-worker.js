self.addEventListener("push", event => {
  if (!event.data) return;
  const message = event.data.json();
  event.waitUntil(self.registration.showNotification(message.title, {
    body: message.body,
    tag: message.tag,
    icon: "./icon.png",
    data: { page: message.page }
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const page = event.notification.data?.page;
  if (![0, 1, 3, 6].includes(page)) return;
  const target = new URL("./", self.registration.scope);
  target.searchParams.set("notification", String(page));
  event.waitUntil(self.clients.openWindow(target.href));
});
