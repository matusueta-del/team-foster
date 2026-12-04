const signatureYear = new Intl.DateTimeFormat("es-AR", {
  year: "numeric", timeZone: "America/Argentina/Buenos_Aires"
});

function fosterSignature(whatsAppUrl) {
  const wordmark = '<span class="ms-firstname">Mat<span class="ms-accent-i">i</span></span><span class="ms-lastname">Sueta</span>';
  return `<div class="ms-signature">
    ${whatsAppUrl
      ? `<a class="ms-wordmark" href="${whatsAppUrl}" target="_blank" rel="noopener"
          aria-label="Mati Sueta en WhatsApp">${wordmark}</a>`
      : `<span class="ms-wordmark">${wordmark}</span>`}
    <div class="ms-divider" aria-hidden="true"></div>
    <p class="ms-credit">Diseño y Desarrollo · ${signatureYear.format(new Date())}</p>
  </div>`;
}
