function localPushSupported() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function getDeviceSubscription() {
  if (!localPushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return registration?.pushManager.getSubscription() ?? null;
}

let pushSetup;

function prepareDevicePush() {
  if (!pushSetup) {
    pushSetup = Promise.all([
      TF.devicePush("publicKey"),
      navigator.serviceWorker.register("push-worker.js").then(() => navigator.serviceWorker.ready)
    ]).catch(error => {
      pushSetup = null;
      throw error;
    });
  }
  return pushSetup;
}

async function updateDevicePushButton() {
  const button = $("enableDevicePush");
  const bell = $("headerPush");
  try {
    const subscription = await getDeviceSubscription();
    const label = subscription ? "Desactivar avisos en este dispositivo" : "Activar avisos en este dispositivo";
    if (button?.isConnected) button.textContent = label;
    if (bell?.isConnected) {
      bell.setAttribute("aria-label", label);
      bell.title = label;
      bell.setAttribute("aria-pressed", String(Boolean(subscription)));
    }
    if (!subscription && localPushSupported() && Notification.permission !== "denied") {
      prepareDevicePush().catch(() => {});
    }
  } catch {
    // The click handler can retry if a browser denies subscription inspection.
  }
}

let changingDevicePush = false;

async function toggleDevicePush(event, { activateOnly = false } = {}) {
  if (changingDevicePush) return;
  const button = event.currentTarget;
  const status = $(activateOnly ? "pushReminderStatus" : "devicePushStatus");
  const announce = message => {
    if (status?.isConnected) status.textContent = message;
    if (button.id === "headerPush") window.alert(message);
  };
  const markReminderActivated = () => {
    if (!activateOnly) return;
    button.hidden = true;
    $("pushReminderDismiss").textContent = "Cerrar";
  };
  if (!localPushSupported()) {
    announce("Si usás iPhone, agregá Team Foster a la pantalla de inicio y abrila desde ahí.");
    return;
  }
  changingDevicePush = true;
  button.disabled = true;
  try {
    const existing = Notification.permission === "granted" ? await getDeviceSubscription() : null;
    if (activateOnly && existing) {
      markReminderActivated();
      announce("Los avisos ya están activos en este dispositivo.");
      return;
    }
    const question = existing
      ? "¿Querés desactivar las notificaciones de Team Foster en este dispositivo?"
      : "¿Querés recibir notificaciones de Team Foster en este dispositivo?";
    if (!activateOnly && !window.confirm(question)) return;
    const permission = Notification.permission === "default"
      ? await Notification.requestPermission() : Notification.permission;
    if (existing) {
      await existing.unsubscribe();
      await TF.devicePush("unsubscribe", { endpoint: existing.endpoint }).catch(() => {});
      TF.recordActivity("push_off").catch(() => {});
      announce("Avisos desactivados en este dispositivo.");
      return;
    }
    if (permission !== "granted") {
      announce("Habilitá las notificaciones en los ajustes del dispositivo.");
      return;
    }
    const [{ publicKey }, registration] = await prepareDevicePush();
    if (typeof publicKey !== "string" || !/^[A-Za-z0-9_-]{87}$/.test(publicKey)) {
      throw new Error("Clave de avisos no disponible");
    }
    const bytes = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")),
      value => value.charCodeAt(0));
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
    try {
      await TF.devicePush("subscribe", { subscription: subscription.toJSON() });
    } catch (error) {
      await subscription.unsubscribe();
      throw error;
    }
    TF.recordActivity("push_on").catch(() => {});
    markReminderActivated();
    announce("Avisos activados en este dispositivo.");
  } catch (error) {
    announce(error.name === "NotAllowedError"
      ? "El dispositivo rechazó los avisos. Revisá los permisos de TEAM FOSTER en Ajustes."
      : error.message || "No se pudieron configurar los avisos. Reintentá.");
  } finally {
    changingDevicePush = false;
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
