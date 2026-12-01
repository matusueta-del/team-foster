(() => {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(navigator.userAgent);
  if (!ios && !android) return;

  const standalone = window.matchMedia("(display-mode: standalone)");
  const dialog = document.getElementById("installApp");
  const primary = document.getElementById("installPrimary");
  const guide = document.getElementById("installGuide");
  const storageKey = "team-foster-install-seen";
  if (typeof dialog.showModal !== "function") return;
  let installPrompt;
  const isInstalled = () => standalone.matches || navigator.standalone === true;

  function remember() {
    try {
      localStorage.setItem(storageKey, "1");
    } catch {
      // A browser without storage can still show and close the instructions.
    }
  }

  function show() {
    if (isInstalled() || dialog.open) return;
    guide.hidden = true;
    primary.hidden = false;
    primary.textContent = ios ? "Agregar" : "Instalar app";
    remember();
    dialog.showModal();
  }

  window.addEventListener("beforeinstallprompt", event => {
    if (!android) return;
    event.preventDefault();
    installPrompt = event;
  });

  primary.addEventListener("click", async () => {
    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = null;
      try {
        await prompt.prompt();
        const { outcome } = await prompt.userChoice;
        if (outcome === "accepted") dialog.close();
        return;
      } catch {
        // Fall back to instructions if the browser cannot show its prompt.
      }
    }
    guide.textContent = ios
      ? "En Safari, tocá Compartir → Agregar a Inicio → Abrir como app web (si aparece) → Agregar."
      : "En Chrome, tocá ⋮ → Instalar app o Agregar a la pantalla de inicio.";
    guide.hidden = false;
    primary.hidden = true;
  });

  document.addEventListener("click", event => {
    if (event.target.closest("[data-install-app]")) show();
  });

  function updateInstallState() {
    document.documentElement.classList.toggle("show-install-entry", !isInstalled());
    if (isInstalled() && dialog.open) dialog.close();
  }

  window.addEventListener("appinstalled", () => {
    remember();
    if (dialog.open) dialog.close();
    document.documentElement.classList.remove("show-install-entry");
  });
  standalone.addEventListener?.("change", updateInstallState);
  updateInstallState();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./push-worker.js").catch(() => {});
  }
  let seen = false;
  try { seen = localStorage.getItem(storageKey) === "1"; } catch {}
  if (!seen && !installInviteLink && !isInstalled()) show();
})();
