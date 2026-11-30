function athletePanel(athletes, escapeHtml) {
  const groups = new Map();
  for (const athlete of athletes) {
    const group = athlete.group_number;
    const count = groups.get(group) ?? { total: 0, active: 0 };
    count.total++;
    if (athlete.active === true) count.active++;
    groups.set(group, count);
  }

  const groupRows = [...groups.entries()]
    .sort(([left], [right]) => (left ?? Infinity) - (right ?? Infinity))
    .map(([group, count]) => `
      <p>
        <b>${group == null ? "Sin grupo" : "Grupo " + escapeHtml(group)}</b>
        · ${count.active} activos de ${count.total}
      </p>
    `).join("");

  return `
    <button type="button" class="link" onclick="go(0)">Volver a Inicio</button>
    <h1>Atletas y grupos</h1>
    <article>
      <h2>Invitar atleta</h2>
      <form id="inviteAthleteForm">
        <p><label>Nombre completo
          <input name="name" maxlength="120" required>
        </label></p>
        <p><label>Correo electrónico
          <input name="email" type="email" maxlength="254" required>
        </label></p>
        <button type="submit" class="primary">Enviar invitación</button>
        <p role="status" class="muted"></p>
      </form>
    </article>
    <div id="athleteDirectory">
      <article>
        <h2>Grupos</h2>
        ${groupRows || '<p class="muted">Todavía no hay integrantes.</p>'}
      </article>
      ${athletes.map(athlete => {
        const paces = Array.isArray(athlete.paces) ? athlete.paces[0] : athlete.paces;
        return `
          <article>
            <details>
              <summary>
                <b>${escapeHtml(athlete.full_name)}</b>
                · ${athlete.group_number == null ? "Sin grupo" : "Grupo " + escapeHtml(athlete.group_number)}
                · ${athlete.active === true ? "Activo" : "Desactivado"}
              </summary>
              <form data-athlete-id="${escapeHtml(athlete.id)}">
                <p><label>Nombre completo
                  <input name="full_name" value="${escapeHtml(athlete.full_name)}" required>
                </label></p>
                <p><label>Número de grupo
                  <input name="group_number" type="number" step="1" min="-2147483648"
                    max="2147483647" value="${escapeHtml(athlete.group_number)}"
                    placeholder="Sin grupo">
                </label></p>
                ${["ccs", "ccm", "ccr"].map(key => `
                  <p><label>${key.toUpperCase()} (min/km)
                    <input name="${key}" value="${escapeHtml(paces?.[key])}" placeholder="5:30">
                  </label></p>
                `).join("")}
                <p><label>Cuenta
                  <select name="active">
                    <option value="true" ${athlete.active === true ? "selected" : ""}>Activa</option>
                    <option value="false" ${athlete.active === true ? "" : "selected"}>Desactivada</option>
                  </select>
                </label></p>
                <button type="submit" class="primary">Guardar cambios</button>
                <p role="status" class="muted"></p>
              </form>
            </details>
          </article>
        `;
      }).join("")}
    </div>
  `;
}

function bindAthletePanel(directory, auth) {
  directory.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.target;
    const status = form.querySelector('[role="status"]');
    const fields = new FormData(form);
    const name = fields.get("full_name").trim();
    if (!name) {
      status.textContent = "Ingresá el nombre del atleta.";
      return;
    }

    const group = fields.get("group_number");
    const controls = [...directory.querySelectorAll("input, select, button")];
    controls.forEach(control => { control.disabled = true; });
    status.textContent = "Guardando…";

    try {
      await auth.saveAthlete({
        target_id: form.dataset.athleteId,
        athlete_name: name,
        athlete_group: group === "" ? null : Number(group),
        athlete_active: fields.get("active") === "true",
        pace_ccs: fields.get("ccs"),
        pace_ccm: fields.get("ccm"),
        pace_ccr: fields.get("ccr")
      });

      if (directory.isConnected) {
        await render();
        const updated = document.getElementById("athleteDirectory");
        if (updated) {
          const notice = document.createElement("p");
          notice.setAttribute("role", "status");
          notice.className = "cyan";
          notice.textContent = "Cambios guardados.";
          updated.prepend(notice);
        }
      }
    } catch (error) {
      status.textContent = error.code === "42501"
        ? "Tu cuenta no tiene permiso para guardar estos cambios."
        : "No se pudieron guardar los cambios. Reintentá.";
    } finally {
      controls.forEach(control => { control.disabled = false; });
    }
  });
}
