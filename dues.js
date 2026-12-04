const firstDuesMonth = "2026-08";
const settledDuesThrough = "2026-10";

function duesByMonth(payments) {
  const byMonth = new Map(payments.map(payment => [payment.period.slice(0, 7), payment]));
  for (const month of duesMonths(settledDuesThrough)) {
    byMonth.set(month, { ...byMonth.get(month), paid: true });
  }
  return byMonth;
}
function athleteDuesPending(dues, today) {
  if (!dues || dues.exempt || !duesAreOpen(today)) return false;
  const month = today.slice(0, 7);
  if (month < dues.firstMonth || month <= settledDuesThrough) return false;
  const current = dues.payments.find(payment => payment.period.slice(0, 7) === month);
  return !current?.paid && !current?.reported_at;
}

const duesMoney = new Intl.NumberFormat("es-AR", {
  style: "currency", currency: "ARS", maximumFractionDigits: 2, minimumFractionDigits: 0
});
const duesCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit"
});
const duesMonthLabel = new Intl.DateTimeFormat("es-AR", {
  timeZone: "UTC", year: "numeric", month: "long"
});

function currentDuesMonth(date = new Date()) {
  const parts = duesCalendar.formatToParts(date);
  return parts.find(part => part.type === "year").value + "-" +
    parts.find(part => part.type === "month").value;
}

function duesFirstMonth(createdAt) {
  if (!createdAt) return firstDuesMonth;
  const createdMonth = currentDuesMonth(new Date(createdAt));
  const nextMonth = new Date(createdMonth + "-01T00:00:00Z");
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  return [firstDuesMonth, nextMonth.toISOString().slice(0, 7)].sort().at(-1);
}

function duesMonths(lastMonth, firstMonth = firstDuesMonth) {
  if (lastMonth < firstMonth) return [];
  const months = [];
  const cursor = new Date(lastMonth + "-01T00:00:00Z");
  while (cursor.toISOString().slice(0, 7) >= firstMonth) {
    months.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() - 1);
  }
  return months;
}

function duesMonthName(month) {
  const label = duesMonthLabel.format(new Date(month + "-01T00:00:00Z")).replace(" de ", " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function duesState(payment) {
  if (!payment) return '<span class="dues-state dues-pending">Impaga</span>';
  if (payment.paid) return '<span class="dues-state dues-paid">✓ Pagada</span>';
  if (payment.reported_at) return '<span class="dues-state dues-review">En revisión</span>';
  return '<span class="dues-state dues-pending">Impaga</span>';
}

function duesPaymentAction(payment, month, olderUnpaid = []) {
  if (payment?.paid) return "";
  if (payment?.reported_at) {
    return '<p class="muted">Informaste el pago. Está pendiente de confirmación.</p>';
  }
  if (olderUnpaid.length) {
    return `<button class="primary" type="button" disabled>Informar pago</button>
      <p class="muted">Para informar este mes, primero tienen que estar confirmadas las cuotas anteriores.</p>`;
  }
  return `
    <form data-dues-action="report" data-month="${safe(month)}">
      <button class="primary" type="submit">Informar pago</button>
      <p class="muted" role="status" hidden></p>
    </form>`;
}

function athleteDuesHistoryRows(months, payments) {
  return months.map(month => {
    const payment = payments.get(month);
    const summary = `
      <span><b>${duesMonthName(month)}</b>
        ${payment?.amount != null ? `<small>${duesMoney.format(payment.amount)}</small>` : ""}</span>
      ${duesState(payment)}`;
    return payment?.paid
      ? `<div class="row">${summary}</div>`
      : `<details><summary class="row">${summary}</summary>${duesPaymentAction(payment, month)}</details>`;
  }).join("");
}

function athleteDuesScreen({ exempt, payments, firstMonth = firstDuesMonth, rate = null }) {
  if (exempt) return '<article class="dues-clear"><h2>Al día</h2></article>';

  const recordedStart = payments.map(payment => payment.period.slice(0, 7)).filter(month => month > settledDuesThrough).sort()[0];
  const months = duesMonths(currentDuesMonth(), recordedStart && recordedStart < firstMonth ? recordedStart : firstMonth);
  const [currentMonth, ...history] = months;
  if (!currentMonth) return `<article><h2>Tu primer abono</h2><p>${duesMonthName(firstMonth)}</p></article>`;
  const byMonth = duesByMonth(payments);
  const current = byMonth.get(currentMonth);
  const amount = current?.amount ?? rate;
  const olderUnpaid = currentMonth < "2027-01" ? [] : history.filter(month => !byMonth.get(month)?.paid);
  const recent = history.slice(0, 3);
  const older = history.slice(3);

  return `
    <article>
      <small>ABONO DEL MES</small>
      <div class="row"><h2>${duesMonthName(currentMonth)}</h2>${duesState(current)}</div>
      ${amount != null ? `<p class="metric dues-amount">${duesMoney.format(amount)}</p>` : ""}
      ${duesPaymentAction(current, currentMonth, olderUnpaid)}
    </article>
    <details class="dues-history-toggle">
      <summary>Historial de pagos</summary>
      ${recent.length
        ? `<article class="dues-history">${athleteDuesHistoryRows(recent, byMonth)}</article>`
        : '<p class="muted">Todavía no hay meses anteriores.</p>'}
      ${older.length ? `<details class="dues-history-older">
        <summary>Ver meses anteriores</summary>
        <article class="dues-history">${athleteDuesHistoryRows(older, byMonth)}</article>
      </details>` : ""}
    </details>
  `;
}

function bindProfileDues(profile, section, content) {
  let loaded = false;
  let loading = false;

  async function load() {
    if (!section.open || loaded || loading || !duesAreOpen(workoutDateKey(workoutToday()))) return;
    loading = true;
    content.textContent = "Cargando abono…";
    try {
      const dues = await TF.payments(profile.id);
      if (!section.isConnected || currentProfile !== profile) return;
      content.innerHTML = athleteDuesScreen(dues);
      loaded = true;
    } catch {
      if (!section.isConnected || currentProfile !== profile) return;
      content.innerHTML = '<p>No se pudo cargar el abono.</p><button type="button" class="link">Reintentar</button>';
      content.querySelector("button").addEventListener("click", load);
    } finally {
      loading = false;
    }
  }

  section.addEventListener("toggle", () => {
    if (section.open) {
      openProfileDues.add(profile);
      load();
    } else {
      openProfileDues.delete(profile);
      if (page === 3) page = 4;
    }
  });
  load();
}

let adminDuesMonth = currentDuesMonth();
let adminDuesSearch = "";
let adminDuesGroup = "";
let adminDuesStatus = "";

function adminDuesDirectory(athletes, payments, starts) {
  athletes = athletes.filter(athlete => !athlete.dues_exempt);
  const byId = new Map(payments.map(payment => [payment.athlete_id, payment]));
  const stateFor = athlete => {
    const payment = byId.get(athlete.id);
    if (!payment && adminDuesMonth < (starts.get(athlete.id) ?? firstDuesMonth)) return "Todavía no corresponde";
    if (adminDuesMonth <= settledDuesThrough) return "Pagada";
    return payment?.paid ? "Pagada" : payment?.reported_at ? "En revisión" : "Impaga";
  };
  const options = ["En revisión", "Impaga", "Pagada", "Todavía no corresponde"];
  return `
    <h2>Cuotas por atleta</h2>
    <input id="adminDuesSearch" type="search" aria-label="Buscar atleta" placeholder="Buscar atleta" value="${safe(adminDuesSearch)}">
    <div class="admin-dues-filters">
      <label>Mes<select id="adminDuesMonth">${duesMonths(currentDuesMonth()).map(month =>
        `<option value="${month}" ${month === adminDuesMonth ? "selected" : ""}>${duesMonthName(month)}</option>`).join("")}</select></label>
      <label>Grupo<select id="adminDuesGroup"><option value="">Todos</option>${groupOptions(adminDuesGroup === "" ? undefined : Number(adminDuesGroup))}</select></label>
      <label>Estado<select id="adminDuesStatus"><option value="">Todos</option>${options.map(state =>
        `<option ${state === adminDuesStatus ? "selected" : ""}>${state}</option>`).join("")}</select></label>
    </div>
    <article class="dues-history" id="adminDuesDirectory">
      ${athletes.map(athlete => `<details data-dues-athlete="${safe(athlete.id)}" data-name="${safe(athlete.full_name)}"
        data-group="${safe(athlete.group_number)}" data-first-month="${starts.get(athlete.id) ?? firstDuesMonth}" data-state="${stateFor(athlete)}">
        <summary class="row"><span><b>${safe(athlete.full_name)}</b><small>${safe(groupName(athlete.group_number))}</small></span>
          <small>${stateFor(athlete)} ›</small></summary>
        <div data-dues-history></div>
      </details>`).join("")}
      <p id="adminDuesEmpty" class="muted" hidden>Sin resultados para estos filtros.</p>
    </article>`;
}

function bindAdminDues() {
  const directory = $("adminDuesDirectory");
  if (!directory) return;
  const normalize = value => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const rows = [...directory.querySelectorAll("[data-dues-athlete]")];
  const filter = () => {
    adminDuesSearch = $("adminDuesSearch").value;
    adminDuesGroup = $("adminDuesGroup").value;
    adminDuesStatus = $("adminDuesStatus").value;
    rows.forEach(row => {
      row.hidden = !normalize(row.dataset.name).includes(normalize(adminDuesSearch.trim()))
        || (adminDuesGroup !== "" && row.dataset.group !== adminDuesGroup)
        || (adminDuesStatus !== "" && row.dataset.state !== adminDuesStatus);
    });
    $("adminDuesEmpty").hidden = rows.some(row => !row.hidden);
  };
  $("adminDuesSearch").addEventListener("input", filter);
  $("adminDuesGroup").addEventListener("change", filter);
  $("adminDuesStatus").addEventListener("change", filter);
  $("adminDuesMonth").addEventListener("change", event => {
    adminDuesMonth = event.target.value;
    render();
  });
  rows.forEach(row => row.addEventListener("toggle", async () => {
    if (!row.open || row.dataset.loaded) return;
    row.dataset.loaded = "true";
    const history = row.querySelector("[data-dues-history]");
    history.textContent = "Cargando historial…";
    try {
      const { exempt, payments } = await TF.adminAthleteDetails(row.dataset.duesAthlete);
      const byMonth = duesByMonth(payments);
      const recordedStart = payments.map(payment => payment.period.slice(0, 7)).filter(month => month > settledDuesThrough).sort()[0];
      const start = [row.dataset.firstMonth, recordedStart].filter(Boolean).sort()[0];
      history.innerHTML = exempt ? "<p>Liberado de cuota</p>"
        : duesMonths(currentDuesMonth(), start).map(month => {
          const payment = byMonth.get(month);
          return `<div class="row"><span>${duesMonthName(month)}${payment?.amount != null ? `<small>${duesMoney.format(payment.amount)}</small>` : ""}</span>
            ${duesState(payment)}</div>`;
        }).join("") || `<p>Primera cuota: ${duesMonthName(row.dataset.firstMonth)}</p>`;
    } catch {
      delete row.dataset.loaded;
      history.textContent = "No se pudo cargar el historial. Cerrá y volvé a abrir para reintentar.";
    }
  }));
  filter();
}

function adminDuesScreen({ reports, rate }, directory) {
  reports = reports.filter(report => report.month_key > settledDuesThrough);
  return `
    <h1>Cuotas</h1>
    <h2>Pagos por confirmar${reports.length ? ` (${reports.length})` : ""}</h2>
    ${reports.map(report => `
      <article>
        <p class="cyan"><b>Nuevo pago informado</b></p>
        <h2>${safe(report.full_name)}</h2>
        <div class="row"><small>${duesMonthName(report.month_key)}</small><b>${report.amount == null ? "Importe sin configurar" : duesMoney.format(report.amount)}</b></div>
        <form data-dues-action="confirm" data-athlete="${safe(report.athlete_id)}" data-month="${safe(report.month_key)}">
          <button class="primary" type="submit">Confirmar pago</button>
          <p class="muted" role="status" hidden></p>
        </form>
      </article>`).join("") || '<article class="muted">No hay pagos por confirmar.</article>'}
    ${directory}
    <article>
      <h2>Modificar importe de la cuota</h2>
      <p class="muted">Importe vigente: ${rate == null ? "Sin configurar" : duesMoney.format(rate)}</p>
      <form data-dues-action="rate">
        <p><label>Nuevo importe (ARS)
          <input type="number" name="amount" step="0.01" min="0.01" max="9999999999.99" required>
        </label></p>
        <p><label>Desde qué mes
          <input type="month" name="month" min="${firstDuesMonth}" pattern="[0-9]{4}-[0-9]{2}" required>
        </label></p>
        <button class="primary" type="submit">Guardar importe</button>
        <p class="muted" role="status" hidden></p>
      </form>
    </article>
  `;
}

async function submitDues(event) {
  const form = event.target;
  const { duesAction, month, athlete } = form.dataset;
  if (!duesAction) return;
  event.preventDefault();
  const profile = currentProfile;
  const button = form.querySelector("button");
  const status = form.querySelector('[role="status"]');
  const fields = new FormData(form);
  if (duesAction === "rate") {
    const amount = Number(fields.get("amount"));
    const effective = fields.get("month");
    if (!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(effective) || effective < firstDuesMonth) {
      status.hidden = false;
      status.textContent = "Elegí un mes válido a partir de agosto de 2026.";
      return;
    }
    if (!window.confirm(`La cuota será de ${duesMoney.format(amount)} desde ${duesMonthName(effective)}. ¿Guardar?`)) return;
  }

  button.disabled = true;
  status.hidden = false;
  status.textContent = "Guardando…";
  try {
    if (duesAction === "report") {
      await TF.reportDuesPayment(profile.id, month);
    } else if (duesAction === "confirm") {
      await TF.adminDues("confirm", { target_athlete: athlete, month_key: month });
    } else if (duesAction === "rate") {
      await TF.adminDues("rate", {
        month_start: fields.get("month") + "-01",
        new_amount: fields.get("amount")
      });
    } else {
      await TF.adminDues("exemption", { target_athlete: athlete, exempt: fields.has("exempt") });
      status.textContent = "Estado de cuota guardado.";
      return;
    }
    if (form.isConnected && currentProfile === profile) await render();
  } catch (error) {
    status.textContent = error.code === "P0001"
      ? "Primero deben confirmarse las cuotas anteriores." : "No se pudo guardar el cambio. Reintentá.";
  } finally {
    button.disabled = false;
  }
}
