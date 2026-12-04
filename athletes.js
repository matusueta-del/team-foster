let athleteAdminPage = "list";

function canEditPatricioPlan(athlete) {
  return isDeveloper(currentProfile) && athlete.role === "admin" &&
    athlete.active && athlete.full_name === "Patricio Foster";
}

function athleteReferencePaces(athlete, plans, today) {
  const baseline = Array.isArray(athlete.paces) ? athlete.paces[0] : athlete.paces;
  const published = plans.filter(plan => plan.group_number === athlete.group_number &&
    plan.published_at && plan.starts_on <= today)
    .sort((left, right) => left.starts_on.localeCompare(right.starts_on));
  return published.reduce((paces, plan) => ({
    ...paces, ...plan.published_paces, ...plan.published_athlete_paces?.[athlete.id]
  }), { ...baseline });
}

function athletePanel(athletes, plans, escapeHtml, legacyDues = null) {
  const back = '<button type="button" class="link" data-athlete-admin="list">‹ Volver a Atletas</button>';
  if (athleteAdminPage === "invite") return `${back}
    <h1>Invitar atleta</h1>
    <article><form id="inviteAthleteForm">
      <p><label>Nombre y apellido<input name="name" maxlength="120" required></label></p>
      <p><label>Correo electrónico<input name="email" type="email" maxlength="254" required></label></p>
      <button type="submit" class="primary">Enviar invitación</button>
      <p role="status" class="muted"></p>
    </form></article>`;

  if (athleteAdminPage === "manual") return `${back}
    <h1>Alta manual</h1><p class="muted">Crear una cuenta sin correo electrónico.</p>
    <article><form data-manual-account="create">
      <p><label>Nombre y apellido<input name="name" maxlength="120" required></label></p>
      <p><label>Grupo<select name="group" required><option value="">Seleccionar grupo</option>${groupOptions()}</select></label></p>
      <p><label>Nombre de usuario<input name="username" maxlength="32" required
        pattern="[a-zA-Z0-9][a-zA-Z0-9._\\-]{2,31}" autocapitalize="none" autocomplete="off" placeholder="Ej. nombre.apellido"></label></p>
      <button type="submit" class="primary">Crear cuenta</button>
      <p class="muted">La app genera una contraseña temporal. El atleta elige la suya al entrar por primera vez.</p>
      <p role="status" class="muted"></p>
      <div data-temporary-credentials role="status" hidden></div>
    </form></article>`;

  const athlete = athletes.find(item => item.id === athleteAdminPage);
  if (athlete) {
    const paces = athleteReferencePaces(athlete, plans, workoutDateKey(workoutToday()));
    if (athlete.selfAdmin) return `${back}<h1>${escapeHtml(athlete.full_name)}</h1>
      <p class="muted">Tu cuenta · Administrador y atleta</p>
      <article><h2>Mis datos del plan</h2>${ownPlanDetailsForm(athlete)}</article>
      <article><h2>Cuota</h2>
        <form data-dues-action="exemption" data-athlete="${escapeHtml(athlete.id)}">
          <p><label class="admin-check"><input type="checkbox" name="exempt" ${athlete.dues_exempt ? "checked" : ""}> Liberado de cuota</label></p>
          <button type="submit" class="primary">Guardar estado de cuota</button>
          <p role="status" class="muted" hidden></p>
        </form>
      </article>
      <article><h2>Ritmos del plan vigente</h2><div class="grid">
        ${["ccs", "ccm", "ccr"].map(key => `<div><small>${key.toUpperCase()}</small>
          <b>${escapeHtml(paces[key] || "—")}</b><small>min/km</small></div>`).join("")}
      </div></article>`;
    if (athlete.role === "admin") return `${back}<h1>${escapeHtml(athlete.full_name)}</h1>
      <p class="muted">Administrador y atleta</p>
      <article><h2>Datos del plan</h2>
        ${canEditPatricioPlan(athlete) ? `<form data-admin-athlete-plan>
          <p><label>Alias en el plan<input name="alias" value="${escapeHtml(athlete.plan_alias)}" maxlength="64"></label></p>
          <p><label>Grupo<select name="group"><option value="">Sin grupo</option>${groupOptions(athlete.group_number)}</select></label></p>
          <button type="submit" class="primary">Guardar datos del plan</button>
          <p role="status" class="muted"></p>
        </form>` : `<p>Grupo: <b>${escapeHtml(groupName(athlete.group_number))}</b></p>
        <p>Alias: <b>${escapeHtml(athlete.plan_alias || "Sin asignar")}</b></p>`}
      </article>`;
    return `${back}<h1>${escapeHtml(athlete.full_name)}</h1>
      <article>
        <h2>Cuenta</h2>
        ${athlete.username ? `<p>Nombre de usuario: <b>${escapeHtml(athlete.username)}</b></p>`
          : athlete.email ? `<p>Correo: <b>${escapeHtml(athlete.email)}</b></p>` : ""}
        <form data-athlete-id="${escapeHtml(athlete.id)}">
          <p><label>Nombre y apellido<input name="full_name" value="${escapeHtml(athlete.full_name)}" maxlength="120" required></label></p>
          <p><label>Alias en el plan<input name="plan_alias" value="${escapeHtml(athlete.plan_alias)}" maxlength="64"></label></p>
          <p><label>Grupo<select name="group_number"><option value="">Sin grupo</option>${groupOptions(athlete.group_number)}</select></label></p>
          <p><label class="admin-check"><input type="checkbox" name="active" ${athlete.active ? "checked" : ""}> Cuenta activa</label></p>
          <p><label class="admin-check"><input type="checkbox" name="exempt" ${athlete.dues_exempt ? "checked" : ""}> Liberado de cuota</label></p>
          ${legacyDues ? `<fieldset data-legacy-dues ${athlete.dues_exempt || athlete.group_number == null ? "hidden disabled" : ""}>
            <legend>Cuotas anteriores</legend>
            ${[["november_paid", "2026-11"], ["december_paid", "2026-12"]].map(([name, month]) =>
              `<label class="admin-check"><input type="checkbox" name="${name}"
                ${legacyDues.payments.some(payment => payment.period.startsWith(month) && payment.paid) ? "checked" : ""}>
                ${duesMonthName(month)} pagada</label>`).join("")}
          </fieldset>` : ""}
          <button type="submit" class="primary">Guardar cambios</button>
          <p role="status" class="muted"></p>
        </form>
      </article>
      <article><h2>Ritmos del plan vigente</h2><div class="grid">
        ${["ccs", "ccm", "ccr"].map(key => `<div><small>${key.toUpperCase()}</small>
          <b>${escapeHtml(paces[key] || "—")}</b><small>min/km</small></div>`).join("")}
      </div></article>
      ${athlete.username && athlete.active ? `
        <article><form data-manual-account="reset" data-athlete="${escapeHtml(athlete.id)}">
          <button type="submit" class="link">Generar nueva contraseña temporal</button>
          <p role="status" class="muted"></p><div data-temporary-credentials role="status" hidden></div>
        </form></article>` : ""}
      <article>
        <h2>Cuenta de prueba</h2>
        <p class="muted">${athlete.isTest ? "Esta cuenta está marcada como de prueba." : "Marcá solo las cuentas que usaste para pruebas."}</p>
        <form data-test-account="mark-test" data-next-test="${!athlete.isTest}" data-athlete="${escapeHtml(athlete.id)}">
          <button type="submit" class="link">${athlete.isTest ? "Quitar marca de prueba" : "Marcar como cuenta de prueba"}</button>
          <p role="status" class="muted"></p>
        </form>
        ${athlete.isTest ? `<form class="test-delete" data-test-account="delete-test"
          data-athlete="${escapeHtml(athlete.id)}" data-name="${escapeHtml(athlete.full_name)}">
          <button type="submit" class="link">Eliminar cuenta</button>
          <p role="status" class="muted"></p>
        </form>` : ""}
      </article>`;
  }

  return `
    <div class="row admin-athletes-title"><h1>Atletas</h1><div>
      <button type="button" class="link admin-invite" data-athlete-admin="invite">${profileIcon("mail")} Invitar</button>
      <button type="button" class="link admin-manual" data-athlete-admin="manual">${profileIcon("user-plus")} Alta manual</button>
    </div></div>
    <div class="admin-athlete-filters">
      <label>Buscar por nombre<input id="adminAthleteSearch" type="search" placeholder="Nombre o apellido"></label>
      <label>Grupo<select id="adminAthleteGroup"><option value="">Todos</option>${groupOptions()}</select></label>
    </div>
    <article class="admin-group-list" id="athleteDirectory">
      ${athletes.map(item => `<button type="button" class="row admin-list-button" data-athlete-admin="${escapeHtml(item.id)}"
        data-athlete-name="${escapeHtml(item.full_name)}" data-athlete-group="${escapeHtml(item.group_number)}">
        <span><b>${escapeHtml(item.full_name)}</b><br><small>${escapeHtml(groupName(item.group_number))} ·
          ${item.selfAdmin || item.role === "admin" ? "Administrador y atleta" : item.active ? "Activa" : "Desactivada"}${item.dues_exempt ? " · Liberado de cuota" : ""}${item.isTest ? " · Prueba" : ""}</small></span>
        <span class="cyan">${item.role === "admin" && !item.selfAdmin && !canEditPatricioPlan(item) ? "Ver" : "Editar"} ›</span>
      </button>`).join("")}
      <p id="adminAthletesEmpty" class="muted" ${athletes.length ? "hidden" : ""}>No hay atletas para esta búsqueda.</p>
    </article>`;
}

function filterAdminAthletes() {
  const normalize = value => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const search = normalize($("adminAthleteSearch").value.trim());
  const group = $("adminAthleteGroup").value;
  const rows = [...$("athleteDirectory").querySelectorAll("[data-athlete-name]")];
  rows.forEach(row => {
    row.hidden = !normalize(row.dataset.athleteName).includes(search) ||
      (group !== "" && row.dataset.athleteGroup !== group);
  });
  $("adminAthletesEmpty").hidden = rows.some(row => !row.hidden);
}

async function submitAthleteAdmin(event) {
  const form = event.target;
  const { athleteId, manualAccount, athlete } = form.dataset;
  const adminAthletePlan = form.hasAttribute("data-admin-athlete-plan");
  if (!athleteId && !manualAccount && !adminAthletePlan) return;
  event.preventDefault();
  if (manualAccount === "reset" && !window.confirm("¿Generar una nueva contraseña temporal?")) return;
  const fields = new FormData(form);
  const button = form.querySelector("button");
  const status = form.querySelector('[role="status"]');
  const credentials = form.querySelector("[data-temporary-credentials]");
  if (credentials) credentials.hidden = true;
  button.disabled = true;
  status.textContent = "Guardando…";
  try {
    if (adminAthletePlan) {
      await TF.savePatricioPlan(fields.get("alias").trim(),
        fields.get("group") === "" ? null : Number(fields.get("group")));
      status.textContent = "Datos del plan guardados.";
      return;
    }
    if (athleteId) {
      const legacy = form.querySelector("[data-legacy-dues]");
      await TF.saveAthlete({
        target_athlete: athleteId, athlete_name: fields.get("full_name").trim(),
        athlete_group: fields.get("group_number") === "" ? null : Number(fields.get("group_number")),
        athlete_active: fields.has("active"), athlete_exempt: fields.has("exempt"),
        athlete_alias: fields.get("plan_alias").trim(),
        ...(legacy && !legacy.disabled ? { november_paid: fields.has("november_paid"),
          december_paid: fields.has("december_paid") } : {})
      });
      status.textContent = "Cambios guardados.";
      return;
    }
    const data = await TF.manualAthlete(manualAccount, manualAccount === "reset" ? { id: athlete } : {
      name: fields.get("name"), username: fields.get("username"), group: Number(fields.get("group"))
    });
    if (!form.isConnected) return;
    status.textContent = "Compartí estos datos directamente con el atleta.";
    credentials.textContent = `Usuario: ${data.username} · Contraseña temporal: ${data.password}`;
    credentials.hidden = false;
    if (manualAccount === "create") form.reset();
  } catch (error) {
    status.textContent = manualAccount ? error.message : error.code === "23505" ? "Ese alias ya está en uso en el grupo."
      : "No se pudieron guardar los cambios. Reintentá."
  } finally {
    button.disabled = false;
  }
}

async function submitTestAccount(event) {
  const form = event.target;
  const { testAccount, athlete, name } = form.dataset;
  if (!testAccount) return;
  event.preventDefault();

  const status = form.querySelector('[role="status"]');
  const deleting = testAccount === "delete-test";
  if (deleting && !window.confirm(`¿Eliminar definitivamente la cuenta de prueba de ${name}?`)) return;

  const button = form.querySelector("button");
  button.disabled = true;
  status.textContent = deleting ? "Eliminando…" : "Guardando…";
  try {
    await TF.manualAthlete(testAccount, { id: athlete, isTest: form.dataset.nextTest === "true" });
    if (!form.isConnected) return;
    if (deleting) athleteAdminPage = "list";
    await render();
  } catch (error) {
    status.textContent = error.message || "No se pudo completar la operación.";
  } finally {
    button.disabled = false;
  }
}
