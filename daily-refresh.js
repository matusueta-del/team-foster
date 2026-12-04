// Ask for a reload on a new local calendar day or when a newer build is available.
window.startDailyRefresh = ({ key, installedVersion, canPrompt, prompt, reload }) => {
  const dateKey = () => new Date().toLocaleDateString("sv-SE");
  const edited = new Set();
  const versionNumber = text => text?.trim().match(/^Versión (\d{4}\.\d{2}\.\d{2}\.\d+)$/)?.[1];
  const installed = versionNumber(installedVersion);
  let lastDay;
  let nextVersionCheck = 0;
  let hasNewVersion = false;
  let prompting = false;
  try { lastDay = localStorage.getItem(key); } catch {}

  function mark(day) {
    lastDay = day;
    try { localStorage.setItem(key, day); } catch {}
  }
  if (!lastDay) mark(dateKey());

  function shouldPrompt() {
    for (const field of edited) {
      if (!field.isConnected) edited.delete(field);
    }
    return !document.hidden && navigator.onLine !== false && !edited.size && !prompting && canPrompt();
  }

  async function check() {
    if (!shouldPrompt()) return;
    if (installed && !hasNewVersion && Date.now() >= nextVersionCheck) {
      nextVersionCheck = Date.now() + 5 * 60_000;
      try {
        const response = await fetch(new URL("./", location.href), { cache: "no-store" });
        if (response.ok) {
          const page = new DOMParser().parseFromString(await response.text(), "text/html");
          const latest = versionNumber(page.getElementById("installedVersion")?.textContent);
          if (latest) hasNewVersion = latest.localeCompare(installed, "en", { numeric: true }) > 0;
        }
      } catch {}
    }
    if (!shouldPrompt() || (!hasNewVersion && lastDay === dateKey())) return;

    prompting = true;
    prompt(() => {
      mark(dateKey());
      reload();
    });
  }

  function noteEdit(event) {
    const field = event.target;
    if (field.matches('textarea, [contenteditable="true"], form select, form input:not([type="search"]), input[type="file"], input:not([type])')) {
      edited.add(field);
    }
  }

  document.addEventListener("input", noteEdit);
  document.addEventListener("change", noteEdit);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("pageshow", check);
  window.addEventListener("online", check);
  setInterval(check, 60_000);
};
