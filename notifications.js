function localPushSupported() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function getDeviceSubscription() {
  if (!localPushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return registration?.pushManager.getSubscription() ?? null;
}

async function updateDevicePushButton() {
  const button = $("enableDevicePush");
  if (!button) return;
  try {
    const subscription = await getDeviceSubscription();
    if (button.isConnected) button.textContent = subscription ? "Desactivar avisos en este dispositivo" : "Activar avisos en este dispositivo";
  } catch {
    // The click handler can retry if a browser denies subscription inspection.
  }
}

async function toggleDevicePush(event) {
  const button = event.currentTarget;
  const status = $("devicePushStatus");
  if (!localPushSupported()) {
    status.textContent = "Si usás iPhone, agregá TEAM FOSTER a la pantalla de inicio y abrila desde ahí.";
    return;
  }
  button.disabled = true;
  try {
    const permission = Notification.permission === "default"
      ? await Notification.requestPermission() : Notification.permission;
    const existing = await getDeviceSubscription();
    if (existing) {
      await existing.unsubscribe();
      await TF.devicePush("unsubscribe", { endpoint: existing.endpoint }).catch(() => {});
      status.textContent = "Avisos desactivados en este dispositivo.";
      return;
    }
    if (permission !== "granted") {
      status.textContent = "Habilitá las notificaciones en los ajustes del dispositivo.";
      return;
    }
    const { publicKey } = await TF.devicePush("publicKey");
    await navigator.serviceWorker.register("push-worker.js");
    const registration = await navigator.serviceWorker.ready;
    const bytes = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")),
      value => value.charCodeAt(0));
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
    try {
      await TF.devicePush("subscribe", { subscription: subscription.toJSON() });
    } catch (error) {
      await subscription.unsubscribe();
      throw error;
    }
    status.textContent = "Avisos activados en este dispositivo.";
  } catch {
    status.textContent = "No se pudieron configurar los avisos. Reintentá.";
  } finally {
    button.disabled = false;
    updateDevicePushButton();
  }
}

async function removeDevicePushOnLogout() {
  const subscription = await getDeviceSubscription();
  if (!subscription) return;
  await subscription.unsubscribe();
  await TF.devicePush("unsubscribe", { endpoint: subscription.endpoint }).catch(() => {});
}
