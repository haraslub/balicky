self.addEventListener("push", (event) => {
  let data;
  try {
    data = event.data.json();
  } catch {
    return;
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Balíčky", {
      body: data.body,
      tag: data.tag,
      data: { url: "/" },
      icon: "/favicon.svg",
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windows) => {
        const existing = windows.find(
          (w) => new URL(w.url).origin === self.location.origin,
        );
        return existing ? existing.focus() : clients.openWindow("/");
      }),
  );
});
