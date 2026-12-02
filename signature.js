function fosterSignature(id, whatsAppUrl) {
  return `<div class="ms-signature" data-signature>

  <div class="ms-stage">
  <button
    class="ms-trigger"
    data-signature-trigger
    type="button"
    aria-label="Resolver el enigma"
    aria-expanded="false"
    aria-controls="${id}-after"
  >

    <!-- Piezas grises -->
    <svg
      class="ms-puzzle"
      viewBox="0 0 160 110"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <path
        class="ms-piece ms-piece-left"
        d="M6 0 H44 Q50 0 50 6 V17
           C50 20 53 20 56 18
           A9 9 0 1 1 56 32
           C53 30 50 30 50 33
           V44 Q50 50 44 50 H6
           Q0 50 0 44 V6 Q0 0 6 0Z"
      />

      <path
        class="ms-piece ms-piece-right"
        d="M0 0 H44 Q50 0 50 6
           V44 Q50 50 44 50 H0 V33
           C0 30 3 30 6 32
           A9 9 0 1 0 6 18
           C3 20 0 20 0 17Z"
      />
    </svg>

  </button>

    <!-- Logo y firma revelada -->
    <div class="ms-brand">

      <svg
        class="ms-logo"
        viewBox="0 0 64 64"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <g
          transform="rotate(-45 32 32)"
          stroke="#00BFFF"
          stroke-width="3"
          stroke-linejoin="round"
          fill="none"
        >
          <path d="M12 12 H29 V24
                   C41 18 41 46 29 40
                   V52 H12 Q9 52 9 49
                   V15 Q9 12 12 12Z"/>

          <path d="M35 12 H52
                   Q55 12 55 15 V49
                   Q55 52 52 52 H35 V46
                   C49 40 49 24 35 18Z"/>
        </g>
      </svg>

      <a class="ms-wordmark" href="${whatsAppUrl}" target="_blank" rel="noopener"
        aria-label="Mati Sueta en WhatsApp" aria-hidden="true" tabindex="-1">
        <span class="ms-firstname">Mati</span><span class="ms-lastname">Sueta</span>

        <svg
          class="ms-underline"
          viewBox="0 0 150 10"
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        >
          <path
            d="M3 7 Q75 -1 147 4"
            stroke="#00BFFF"
            stroke-width="2.4"
            stroke-linecap="round"
            fill="none"
          />
        </svg>
      </a>

    </div>
  </div>

  <!-- Estado inicial -->
  <div data-signature-mystery id="${id}-mystery">
    <p class="ms-code">CCS · CCM · CCR</p>
    <p class="ms-mystery">Nada es casualidad.</p>
  </div>

  <div class="ms-divider"></div>

  <div data-signature-before id="${id}-before">
    <p class="ms-message">
      Una firma para resolver, no para leer.
    </p>
    <p class="ms-question">¿Puedes resolverlo?</p>
  </div>

  <!-- Estado resuelto -->
  <div data-signature-after id="${id}-after" hidden aria-live="polite">
    <p class="ms-message">
      Uniste las piezas que faltaban.
    </p>
    <p class="ms-credit">
      Diseño y Desarrollo · 2026
    </p>
  </div>

</div>`;
}

const signatureTimers = new WeakMap();

document.getElementById("app").addEventListener("click", event => {
  const trigger = event.target.closest("[data-signature-trigger]");
  if (!trigger) return;

  const signature = trigger.closest("[data-signature]");
  const mystery = signature.querySelector("[data-signature-mystery]");
  const before = signature.querySelector("[data-signature-before]");
  const after = signature.querySelector("[data-signature-after]");
  const name = signature.querySelector(".ms-wordmark");
  const solved = signature.classList.toggle("is-solved");

  clearTimeout(signatureTimers.get(signature));
  trigger.setAttribute("aria-expanded", String(solved));
  trigger.setAttribute("aria-label", solved ? "Volver al enigma" : "Resolver el enigma");

  if (!solved) {
    mystery.hidden = false;
    before.hidden = false;
    after.hidden = true;
    name.setAttribute("aria-hidden", "true");
    name.tabIndex = -1;
    return;
  }

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  signatureTimers.set(signature, setTimeout(() => {
    if (!signature.isConnected) return;
    mystery.hidden = true;
    before.hidden = true;
    after.hidden = false;
    name.setAttribute("aria-hidden", "false");
    name.tabIndex = 0;
    navigator.vibrate?.(20);
  }, reducedMotion ? 0 : 750));
});
