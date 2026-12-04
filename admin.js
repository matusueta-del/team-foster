const teamGroups = ["Iniciación", "Grupo 1", "Grupo 2", "Grupo 3", "Grupo 4", "Grupo 5", "Grupo 6"];
const groupName = number => number == null ? "Sin grupo" : teamGroups[number] ?? "Grupo " + number;
const groupOptions = selected => teamGroups.map((label, number) =>
  `<option value="${number}" ${number === selected ? "selected" : ""}>${label}</option>`).join("");
let adminMode = false;
let planAdminStart = null;
let planAdminGroup = null;

function ownPlanDetailsForm(profile) {
  return `<form id="adminOwnAliasForm">
    <p><label>Mi alias en el plan<input name="alias" value="${safe(profile.plan_alias)}" maxlength="64"></label></p>
    <p><label>Mi grupo<select name="group"><option value="">Sin grupo</option>${groupOptions(profile.group_number)}</select></label></p>
    <button type="submit" class="primary">Guardar datos del plan</button>
    <p role="status" class="muted"></p>
  </form>`;
}

let adminReportPeriod = "week";

function adminReport(rows, start, end, available) {
  const period = `<label>Período<select id="adminReportPeriod">
    <option value="week" ${adminReportPeriod === "week" ? "selected" : ""}>Esta semana</option>
    <option value="month" ${adminReportPeriod === "month" ? "selected" : ""}>Este mes</option>
    </select></label>`;
  const totals = entries => entries.reduce((sum, row) => ({
    assigned: sum.assigned + Number(row.assigned),
    completed: sum.completed + Number(row.completed),
    km: sum.km + Number(row.actual_km),
    distances: sum.distances + Number(row.distances_logged)
  }), { assigned: 0, completed: 0, km: 0, distances: 0 });
  const summary = ({ assigned, completed, km, distances }) => {
    const ratio = assigned ? Math.round(completed / assigned * 100) : 0;
    return `<div class="row"><span>${completed} de ${assigned} realizados</span><b>${assigned ? ratio + " %" : "—"}</b></div>
      <div class="progress" aria-hidden="true"><i style="width:${ratio}%"></i></div>
      <small>${distances ? workoutKm.format(km) + " km registrados" : "Sin kilómetros registrados"}</small>`;
  };
  const groups = new Map();
  for (const row of rows ?? []) {
    if (!groups.has(row.group_number)) groups.set(row.group_number, []);
    groups.get(row.group_number).push(row);
  }
  return `<h2>Seguimiento de entrenamientos</h2>
    <article class="admin-report">
      ${period}
      ${available ? `<p class="muted">${workoutRangeLabel.formatRange(start, end)} · Hasta hoy. Cuenta lo que cada atleta marcó como realizado.</p>`
        : '<p class="muted">Las estadísticas empiezan el 21 de diciembre de 2026.</p>'}
      ${!available ? "" : `
      ${rows == null ? '<p>No se pudo cargar el reporte.</p><button class="link" type="button" onclick="render()">Reintentar</button>'
        : !rows.length ? '<p>Todavía no hay atletas activos.</p>' : `
        ${summary(totals(rows))}
        ${Array.from(groups, ([group, athletes]) => `<details>
          <summary>${safe(groupName(group))} · ${athletes.length} ${athletes.length === 1 ? "atleta" : "atletas"}</summary>
          ${summary(totals(athletes))}
          <ul>${athletes.map(athlete => `<li><b>${safe(athlete.full_name)}</b>${summary(totals([athlete]))}</li>`).join("")}</ul>
        </details>`).join("")}
      `}`}
    </article>`;
}

function adminDashboard(dues, plans, workoutReport) {
  const today = workoutDateKey(workoutToday());
  const published = plans.filter(plan => plan.published_at && plan.starts_on <= today &&
    workoutDateKey(addWorkoutDays(new Date(plan.starts_on + "T00:00:00Z"), plan.published_duration - 1)) >= today);
  return `
    <small class="cyan">ADMINISTRACIÓN</small>
    <h1>Hola, ${safe(currentProfile.full_name?.trim().split(/\s+/)[0] || "Administrador")}</h1>
    <h2>Pendientes</h2>
    ${dues ? `<article class="row"><div><b>Pagos por confirmar</b><br><small>${dues.reports.filter(report => report.month_key > settledDuesThrough).length} por confirmar</small></div>
      <button type="button" class="link" onclick="go(6)">Ver cuotas ›</button></article>` : ""}
    <article class="row"><div><b>Planes por publicar</b><br><small>${published.length} de 7 grupos publicados</small></div>
      <button type="button" class="link" onclick="go(7)">Ver planes ›</button></article>
    ${workoutReport}`;
}

function adminPlansScreen(plans, members) {
  const active = plans.find(plan => plan.starts_on <= workoutDateKey(workoutToday()) &&
    addWorkoutDays(new Date(plan.starts_on + "T00:00:00Z"), (plan.published_duration ?? plan.draft_duration) - 1) >= workoutToday());
  const selected = planAdminStart ?? active?.starts_on ?? workoutDateKey(workoutRange("week")[0]);
  planAdminStart = selected;
  const start = new Date(selected + "T00:00:00Z");
  const forPeriod = plans.filter(plan => plan.starts_on === selected);
  const plan = forPeriod.find(item => item.group_number === planAdminGroup);
  const latest = plans.filter(item => item.group_number === planAdminGroup).sort((left, right) =>
    Date.parse(right.updated_at) - Date.parse(left.updated_at) ||
    right.starts_on.localeCompare(left.starts_on) || right.id.localeCompare(left.id))[0];
  const duration = plan?.draft_duration ?? (forPeriod.length && forPeriod.every(item => item.draft_duration === 7) ? 7 : 14);
  const end = addWorkoutDays(start, duration - 1);
  const dateLabel = workoutRangeLabel.formatRange(start, end);
  const range = `<p class="muted">${dateLabel}</p>`;

  if (planAdminGroup == null) return `
    <h1>Planes</h1>${range}
    <label>Inicio de la quincena <input id="adminPlanStart" type="date" value="${safe(selected)}" required></label>
    <details><summary>Quincenas registradas</summary>
      ${[...new Set(plans.map(plan => plan.starts_on))].map(date => `<button type="button" class="link" data-plan-admin-period="${safe(date)}">
        ${workoutRangeLabel.format(new Date(date + "T00:00:00Z"))}</button>`).join("") || "<p>Sin planes cargados.</p>"}
    </details>
    <article><b>Publicación por grupo</b>
      <p class="muted">${forPeriod.filter(plan => plan.published_at).length} de 7 grupos publicados</p>
    </article>
    <article class="admin-group-list">
      ${teamGroups.map((label, number) => {
        const plan = forPeriod.find(plan => plan.group_number === number);
        const isDraft = plan && (!plan.published_at || plan.updated_at !== plan.published_at);
        return `<button class="row admin-list-button" type="button" data-plan-admin-group="${number}">
          <b>${label}</b><small class="${isDraft ? "admin-draft" : plan?.published_at ? "admin-published" : ""}">
            ${isDraft ? "Borrador" : plan?.published_at ? "Publicado" : "Sin cargar"} ›
          </small></button>`;
      }).join("")}
    </article>`;

  const days = new Map((plan?.draft_days ?? []).map(day => [day.day_index, day]));
  const paces = plan?.draft_paces ?? {};
  return `
    <button class="link" type="button" data-plan-admin-back>‹ Volver a grupos</button>
    <h1>${teamGroups[planAdminGroup]}</h1><p class="muted" data-plan-effective-range>${dateLabel}</p>
    ${latest ? `<article class="test-delete" data-plan-removal>
      <button type="button" class="link" data-remove-latest-plan="${safe(latest.id)}"
        data-version="${safe(latest.updated_at)}" data-group="${safe(latest.group_number)}">Eliminar último plan</button>
      <small>${workoutRangeLabel.format(new Date(latest.starts_on + "T00:00:00Z"))}</small>
      <p role="status" class="muted" hidden></p>
    </article>` : ""}
    <form id="adminPlanForm">
      <article>
        <p><label>Duración<select name="duration">
          <option value="7" ${duration === 7 ? "selected" : ""}>Una semana</option>
          <option value="14" ${duration === 14 ? "selected" : ""}>Dos semanas</option>
        </select></label></p>
        <details>
          <summary>Pegar plan de Patricio</summary>
          <p><label>Texto del plan<textarea rows="8" data-plan-import-text placeholder="Semana del…"></textarea></label></p>
          <button type="button" class="link" data-parse-plan>Revisar texto</button>
          <p class="muted" role="status" data-import-status></p>
        </details>
        <div data-import-assignments aria-label="Asignaciones de integrantes"></div>
        <div data-plan-import-confirm>
          <button class="primary" type="submit" value="publish">Confirmar y publicar plan</button>
          <p role="status" class="muted" data-plan-save-status></p>
        </div>
      </article>
      <article>
        <h2>Ritmos del grupo · min/km</h2>
        <div class="grid admin-pace-fields">
          ${["ccs", "ccm", "ccr"].map(key => `<label>${key.toUpperCase()}
            <input name="${key}" value="${safe(paces[key])}" placeholder="4:30" pattern="[0-9]{1,2}:[0-5][0-9]">
          </label>`).join("")}
        </div>
      </article>
      <article>
        <details><summary>Ritmos individuales · min/km</summary>
          ${members.map(member => `<div data-plan-member="${safe(member.id)}" data-name="${safe(member.full_name)}" data-alias="${safe(member.plan_alias)}">
            <p><b>${safe(member.full_name)}</b>${member.plan_alias ? ` <small>· ${safe(member.plan_alias)}</small>` : ""}</p>
            <div class="grid admin-pace-fields">
              ${["ccs","ccm","ccr"].map(key => `<label>${key.toUpperCase()}<input data-individual-pace="${key}"
                value="${safe(plan?.draft_athlete_paces?.[member.id]?.[key])}" pattern="[0-9]{1,2}:[0-5][0-9]"></label>`).join("")}
            </div>
          </div>`).join("") || "<p>Este grupo no tiene integrantes activos.</p>"}
        </details>
      </article>
      ${[0, 1].map(week => `<section data-admin-plan-week="${week}" ${week === 1 && duration === 7 ? "hidden" : ""}>
        <h2>Semana ${week + 1}</h2><article class="admin-group-list">
        ${Array.from({ length: 7 }, (_, weekday) => {
          const index = week * 7 + weekday;
          const day = days.get(index);
          const date = addWorkoutDays(start, index);
          const displayTitle = day?.is_rest ? "Descanso" : day?.title
            ? workoutDisplayTitle({ ...day, workout_date: workoutDateKey(date) }) : "Sin cargar";
          return `<details class="admin-plan-day" data-index="${index}">
            <summary class="row"><span>${workoutDayLabel.format(date)}</span>
              <small>${safe(displayTitle)}</small></summary>
            <p><label class="admin-check"><input type="checkbox" name="rest" ${day?.is_rest ? "checked" : ""}> Descanso</label></p>
            <p><label>Entrenamiento<input name="title" maxlength="120" value="${safe(day?.is_rest ? "" : day?.title)}"></label></p>
            <p><label>Distancia prevista (km)<input name="km" type="number" min="0" max="999999.99" step="0.01" value="${safe(day?.planned_km)}"></label></p>
            <p><label>Tramos y detalles<textarea name="description" rows="3" maxlength="3000">${safe(day?.description)}</textarea></label></p>
          </details>`;
        }).join("")}</article>`).join("")}
      <button class="link" type="submit" value="draft">Guardar borrador</button>
      <button class="primary" type="submit" value="publish">${plan?.published_at ? "Publicar cambios" : "Publicar plan"}</button>
      <p role="status" class="muted" data-plan-save-status></p>
    </form>`;
}

function updateAdminPlanDuration(form) {
  const duration = Number(form.elements.duration.value);
  const second = form.querySelector('[data-admin-plan-week="1"]');
  second.hidden = duration === 7;
  second.querySelectorAll("input,textarea").forEach(field => { field.disabled = duration === 7; });
  const start = new Date(planAdminStart + "T00:00:00Z");
  document.querySelector("[data-plan-effective-range]").textContent =
    workoutRangeLabel.formatRange(start, addWorkoutDays(start, duration - 1));
}

async function submitAdminPlan(event) {
  const form = event.target;
  if (form.id !== "adminPlanForm") return;
  event.preventDefault();
  const publish = event.submitter?.value === "publish";
  const status = event.submitter?.closest("[data-plan-import-confirm]")?.querySelector("[data-plan-save-status]")
    ?? form.querySelector(":scope > [data-plan-save-status]");
  const source = form.querySelector("[data-plan-import-text]").value;
  if (source.trim() && source !== form.dataset.reviewedPlanText) {
    previewPlanImport(form);
    status.textContent = "Revisá el resultado de la importación antes de guardar.";
    return;
  }
  const duration = Number(form.elements.duration.value);
  const days = [...form.querySelectorAll("[data-index]")].filter(row => Number(row.dataset.index) < duration).flatMap(row => {
    const rest = row.querySelector('[name="rest"]').checked;
    const title = row.querySelector('[name="title"]').value.trim();
    const km = row.querySelector('[name="km"]').value;
    const description = row.querySelector('[name="description"]').value.trim();
    if (!rest && !title && !km && !description) return [];
    return [{ day_index: Number(row.dataset.index), is_rest: rest, title: rest ? "Descanso" : title,
      description: rest ? null : description || null, planned_km: rest || !km ? null : Number(km) }];
  });
  if (days.some(day => !day.title) || (publish && !days.length)) {
    status.textContent = "Ingresá un título en cada día cargado y completá al menos un día para publicar.";
    return;
  }
  const paces = Object.fromEntries(["ccs", "ccm", "ccr"].flatMap(key => {
    const value = form.elements[key].value.trim();
    return value ? [[key, value]] : [];
  }));
  const athletePaces = Object.fromEntries([...form.querySelectorAll("[data-plan-member]")].flatMap(member => {
    const values = Object.fromEntries([...member.querySelectorAll("[data-individual-pace]")]
      .filter(input => input.value.trim()).map(input => [input.dataset.individualPace, input.value.trim()]));
    return Object.keys(values).length ? [[member.dataset.planMember, values]] : [];
  }));
  const imported = [...form.querySelectorAll("[data-import-paces]")];
  if (imported.some(select => !select.value)) {
    status.textContent = "Vinculá los alias pendientes o marcá cuáles querés omitir.";
    return;
  }
  const importedById = new Map();
  for (const select of imported) {
    if (select.value === "__ignore") continue;
    const pacesForAthlete = JSON.parse(select.dataset.importPaces);
    if (importedById.has(select.value) && JSON.stringify(importedById.get(select.value)) !== JSON.stringify(pacesForAthlete)) {
      status.textContent = "Hay dos filas con ritmos distintos para un mismo atleta. Revisá la asignación.";
      return;
    }
    importedById.set(select.value, pacesForAthlete);
    athletePaces[select.value] = pacesForAthlete;
  }
  if (publish && !window.confirm(`¿Publicar el plan para ${teamGroups[planAdminGroup]}?`)) return;
  const buttons = [...form.querySelectorAll("button")];
  buttons.forEach(button => { button.disabled = true; });
  status.textContent = "Guardando…";
  try {
    await TF.groupPlans({ group_id: planAdminGroup, start_day: planAdminStart, duration, days, paces, athlete_paces: athletePaces, publish });
    if (form.isConnected) {
      planAdminGroup = null;
      await render();
    }
  } catch (error) {
    status.textContent = error.code === "23514" ? "Ya hay un plan publicado para fechas que se superponen."
      : "No se pudo guardar el plan. Reintentá.";
  } finally {
    buttons.forEach(button => { button.disabled = false; });
  }
}

async function removeLatestPlan(button) {
  if (button.disabled) return;
  const { removeLatestPlan: planId, version, group } = button.dataset;
  const name = teamGroups[Number(group)];
  if (!window.confirm(`¿Eliminar el último plan de ${name}? Los entrenamientos realizados se conservan.`)) return;

  const status = button.closest("[data-plan-removal]").querySelector('[role="status"]');
  button.disabled = true;
  status.hidden = false;
  status.textContent = "Eliminando…";
  try {
    await TF.removeLatestGroupPlan(planId, version);
    if (button.isConnected) {
      planAdminGroup = null;
      await render();
    }
  } catch (error) {
    status.textContent = error.code === "40001"
      ? "El último plan cambió. Volvé a la lista de grupos y revisalo."
      : error.code === "42501"
        ? "No se pudo verificar el permiso de administrador. El plan sigue disponible."
        : "No se pudo confirmar el borrado. Revisá el plan y reintentá.";
  } finally {
    button.disabled = false;
  }
}
