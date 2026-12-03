const signatureYear = new Intl.DateTimeFormat("es-AR", {
  year: "numeric", timeZone: "America/Argentina/Buenos_Aires"
});

function fosterSignature(whatsAppUrl) {
  return `<div class="ms-signature">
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
        aria-label="Mati Sueta en WhatsApp">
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
    <div class="ms-divider" aria-hidden="true"></div>
    <p class="ms-credit">Diseño y Desarrollo · ${signatureYear.format(new Date())}</p>
  </div>`;
}
