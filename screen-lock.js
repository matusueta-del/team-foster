const screenLock = (() => {
  const idleMs = 40_000;
  const dialog = document.getElementById("screenLock");
  const status = dialog.querySelector('[role="status"]');
  const unlock = dialog.querySelector("[data-unlock]");
  const encoder = new TextEncoder();
  let account = null;
  let credential = null;
  let lastActivity = 0;
  let timer;

  const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
  const challengeText = bytes => encode(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  const random = () => crypto.getRandomValues(new Uint8Array(32));
  const digest = bytes => crypto.subtle.digest("SHA-256", bytes);
  const storageKey = id => `team-foster.screen-lock.${id}`;

  function lock() {
    if (!credential || dialog.open) return;
    status.textContent = "";
    dialog.showModal();
  }

  function checkIdle() {
    clearTimeout(timer);
    if (!credential || dialog.open) return;
    const remaining = idleMs - (Date.now() - lastActivity);
    if (remaining <= 0) lock();
    else timer = setTimeout(checkIdle, remaining);
  }

  function activity() {
    if (!credential || dialog.open || document.hidden) return;
    const now = Date.now();
    if (now - lastActivity >= idleMs) return checkIdle();
    lastActivity = now;
  }

  function useAccount(id) {
    if (account === id) return;
    clearTimeout(timer);
    account = id;
    credential = null;
    if (dialog.open) dialog.close();
    if (!id) return;
    try {
      credential = JSON.parse(localStorage.getItem(storageKey(id)));
    } catch {
      return;
    }
    if (credential) lock();
  }

  // WebAuthn returns DER-encoded ECDSA signatures. Web Crypto expects r and s as two 32-byte integers.
  function p256Signature(buffer) {
    const der = new Uint8Array(buffer);
    if (der[0] !== 0x30 || der[1] !== der.length - 2) throw new Error("Firma inválida");
    const raw = new Uint8Array(64);
    let offset = 2;
    for (let part = 0; part < 2; part++) {
      if (der[offset++] !== 2) throw new Error("Firma inválida");
      const length = der[offset++];
      if (!length || length > 33 || offset + length > der.length) throw new Error("Firma inválida");
      const integer = der.subarray(offset, offset + length);
      if ((integer[0] & 0x80) || (length === 33 && integer[0] !== 0)) throw new Error("Firma inválida");
      const value = length === 33 ? integer.subarray(1) : integer;
      raw.set(value, part * 32 + 32 - value.length);
      offset += length;
    }
    if (offset !== der.length) throw new Error("Firma inválida");
    return raw;
  }

  async function verify(assertion, saved, challenge) {
    if (!assertion || encode(assertion.rawId) !== saved.id) return false;
    const { authenticatorData, clientDataJSON, signature } = assertion.response;
    const client = JSON.parse(new TextDecoder().decode(clientDataJSON));
    if (client.type !== "webauthn.get" || client.origin !== location.origin ||
        client.crossOrigin || client.challenge !== challengeText(challenge)) return false;
    const data = new Uint8Array(authenticatorData);
    const rpHash = new Uint8Array(await digest(encoder.encode(location.hostname)));
    if (data.length < 37 || (data[32] & 5) !== 5 || !rpHash.every((value, index) => value === data[index])) return false;
    const signed = new Uint8Array(data.length + 32);
    signed.set(data);
    signed.set(new Uint8Array(await digest(clientDataJSON)), data.length);
    const key = await crypto.subtle.importKey("spki", decode(saved.key), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, p256Signature(signature), signed);
  }

  unlock.addEventListener("click", async () => {
    const saved = credential;
    const id = account;
    if (!saved || unlock.disabled) return;
    unlock.disabled = true;
    status.textContent = "";
    try {
      const challenge = random();
      const assertion = await navigator.credentials.get({ publicKey: {
        challenge, rpId: location.hostname, userVerification: "required", timeout: 60_000,
        allowCredentials: [{ id: decode(saved.id), type: "public-key", transports: ["internal"] }]
      } });
      if (!await verify(assertion, saved, challenge)) throw new Error("Verificación inválida");
      if (account !== id || credential !== saved) return;
      lastActivity = Date.now();
      dialog.close();
      checkIdle();
    } catch {
      if (account === id) status.textContent = "No se pudo verificar tu identidad. Volvé a intentar o iniciá sesión de nuevo.";
    } finally {
      unlock.disabled = false;
    }
  });

  dialog.addEventListener("cancel", event => event.preventDefault());
  for (const event of ["pointerdown", "keydown", "wheel", "scroll", "input"]) {
    document.addEventListener(event, activity, { capture: true, passive: true });
  }
  document.addEventListener("visibilitychange", checkIdle);
  window.addEventListener("pageshow", checkIdle);

  async function toggle(button, feedback) {
    const id = account;
    if (!id || button.disabled) return;
    feedback.textContent = "";
    button.disabled = true;
    try {
      if (credential) {
        localStorage.removeItem(storageKey(id));
        credential = null;
        clearTimeout(timer);
      } else {
        if (!await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable()) {
          feedback.textContent = "Este navegador o dispositivo no tiene desbloqueo compatible.";
          return;
        }
        const created = await navigator.credentials.create({ publicKey: {
          challenge: random(), rp: { name: "TEAM FOSTER", id: location.hostname },
          user: { id: encoder.encode(id), name: "TEAM FOSTER", displayName: "Bloqueo de TEAM FOSTER" },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }],
          authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" },
          timeout: 60_000, attestation: "none"
        } });
        if (account !== id) return;
        const key = created?.response.getPublicKey?.();
        if (!key || created.response.getPublicKeyAlgorithm?.() !== -7) throw new Error("Llave incompatible");
        const saved = { id: encode(created.rawId), key: encode(key) };
        localStorage.setItem(storageKey(id), JSON.stringify(saved));
        credential = saved;
        lastActivity = Date.now();
        checkIdle();
      }
      button.textContent = credential ? "Desactivar bloqueo" : "Activar bloqueo";
      feedback.textContent = credential ? "Bloqueo activado en este dispositivo." : "Bloqueo desactivado en este dispositivo.";
    } catch {
      feedback.textContent = "No se pudo cambiar el bloqueo. Volvé a intentar.";
    } finally {
      button.disabled = false;
    }
  }

  return {
    useAccount, toggle,
    enabled: () => !!credential,
    forget(id) {
      try { localStorage.removeItem(storageKey(id)); } catch { /* Storage may be unavailable. */ }
    }
  };
})();
