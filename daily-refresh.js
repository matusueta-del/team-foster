// Ask for a reload when a newer build is available.
window.startVersionRefresh = ({ installedVersion, canPrompt, prompt, reload }) => {
  const edited = new Set();
  const versionNumber = text => text?.trim().match(/^Versión (\d{4}\.\d{2}\.\d{2}\.\d+)$/)?.[1];
  const installed = versionNumber(installedVersion);
  let nextVersionCheck = 0;
  let checkingVersion = false;
  let hasNewVersion = false;
  let prompting = false;

  function shouldPrompt() {
    for (const field of edited) {
      if (!field.isConnected) edited.delete(field);
    }
    return !document.hidden && navigator.onLine !== false && !edited.size && !prompting && canPrompt();
  }

  async function check(force = false) {
    if (!shouldPrompt()) return;
    if (installed && !hasNewVersion && !checkingVersion && (force || Date.now() >= nextVersionCheck)) {
      checkingVersion = true;
      nextVersionCheck = Date.now() + 5 * 60_000;
      try {
        const response = await fetch(new URL("./", location.href), { cache: "no-store" });
        if (response.ok) {
          const page = new DOMParser().parseFromString(await response.text(), "text/html");
          const latest = versionNumber(page.getElementById("installedVersion")?.textContent);
          if (latest) hasNewVersion = latest.localeCompare(installed, "en", { numeric: true }) > 0;
        }
      } catch {
        // A connection failure can be retried on the next foreground event.
      } finally {
        checkingVersion = false;
      }
    }
    if (!hasNewVersion || !shouldPrompt()) return;

    prompting = true;
    prompt(reload);
  }

  function noteEdit(event) {
    const field = event.target;
    if (field.matches('textarea, [contenteditable="true"], form select, form input:not([type="search"]), input[type="file"], input:not([type])')) {
      edited.add(field);
    }
  }

  document.addEventListener("input", noteEdit);
  document.addEventListener("change", noteEdit);
  const checkNow = () => check(true);
  document.addEventListener("visibilitychange", checkNow);
  window.addEventListener("pageshow", checkNow);
  window.addEventListener("online", checkNow);
  setInterval(check, 60_000);
  return checkNow;
};
