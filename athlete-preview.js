const athletePreviewTabs = { home: "Inicio", plan: "Plan", progress: "Progreso", profile: "Perfil" };

function athletePreviewScreen() {
  return `<article>
    <h2>Ver como atleta</h2>
    <label>Usuario<select id="athletePreviewUser" disabled><option>Cargando usuarios…</option></select></label>
    <p id="athletePreviewStatus" class="muted" role="status"></p>
  </article>
  <section id="athletePreview" hidden aria-label="Vista del atleta"></section>`;
}

function previewMarkup(panel, html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const element of template.content.querySelectorAll("[onclick]")) element.removeAttribute("onclick");
  for (const element of template.content.querySelectorAll("[id]")) element.id = "preview-" + element.id;
  for (const element of template.content.querySelectorAll("[aria-labelledby], [aria-describedby], label[for]")) {
    for (const attribute of ["aria-labelledby", "aria-describedby", "for"]) {
      if (element.hasAttribute(attribute)) {
        element.setAttribute(attribute, element.getAttribute(attribute).split(/\s+/)
          .map(id => "preview-" + id).join(" "));
      }
    }
  }
  const navigation = "[data-preview-tab], [data-plan-week-change], [data-plan-day], [data-progress-period], input[name=planView]";
  for (const control of template.content.querySelectorAll("button, input, textarea, select")) {
    if (!control.matches(navigation)) control.disabled = true;
  }
  panel.replaceChildren(template.content);
}

const athletePreviewRefreshers = new WeakMap();

function refreshAthletePreview() {
  return athletePreviewRefreshers.get($("athletePreview"))?.();
}

function bindAthletePreview(developer) {
  const select = $("athletePreviewUser");
  const status = $("athletePreviewStatus");
  const panel = $("athletePreview");
  let tab = "home";
  let period = "week";
  let week = 0;
  let day = null;
  let view;
  let request = 0;

  function isCurrent() {
    return select.isConnected && currentProfile === developer && developerMode && !($("screenLock")?.open);
  }

  async function show() {
    if (!isCurrent()) return;
    const revision = ++request;
    const selected = select.value;
    panel.hidden = !selected;
    panel.replaceChildren();
    status.textContent = selected ? "Cargando vista del atleta…" : "";
    if (!selected) return;
    const today = workoutToday();
    const [start, end] = workoutRange(tab === "progress" ? period : "week",
      tab === "plan" ? addWorkoutDays(today, week * 7) : today);
    try {
      const { profile, workouts, paces, dues } = await TF.developerAthletePreview(
        selected, workoutDateKey(start), workoutDateKey(tab === "home" ? addWorkoutDays(end, 7) : end)
      );
      if (revision !== request || !isCurrent()) return;
      const screens = {
        home: () => athleteHomeScreen(profile, workouts, today, workoutDateKey(end),
          athleteDuesPending({ exempt: profile.dues_exempt, firstMonth: duesFirstMonth(profile.accountCreatedAt),
            payments: dues ? [dues] : [] }, workoutDateKey(today)), paces),
        plan: () => planScreen(workouts, today, start, end, view ?? profile.planView, paces,
          { selectedDay: day, openWorkout: null, savingView: false }) + planPacesCard(paces, profile.group_number),
        progress: () => progressScreen(workouts, period, start, end),
        profile: () => profileScreen(profile, { preview: true })
      };
      previewMarkup(panel, `<article><div class="row">
        <h2>Viendo como ${safe(profile.full_name || "Cuenta sin nombre")}</h2>
        <span class="avatar preview-avatar" aria-hidden="true">
          ${safe(profileInitials(profile))}
          <img data-preview-avatar alt="" hidden>
        </span>
        </div>
        <p class="muted">Vista de solo lectura</p>
        <div class="tabs" role="group" aria-label="Pantallas del atleta">
          ${Object.entries(athletePreviewTabs).map(([key, label]) => `<button type="button"
            data-preview-tab="${key}" class="${tab === key ? "on" : ""}" aria-pressed="${tab === key}">${label}</button>`).join("")}
        </div></article>${screens[tab]()}`);
      status.textContent = "";
      profileAvatarUrl(profile).then(url => {
        if (revision !== request || !isCurrent()) return;
        for (const photo of panel.querySelectorAll("[data-preview-avatar], #preview-profileAvatarImage")) {
          photo.onload = () => { photo.hidden = false; };
          photo.src = url;
        }
      }).catch(() => {});
    } catch {
      if (revision === request && isCurrent()) {
        status.textContent = "No se pudo cargar la vista. Volvé a seleccionar el usuario para reintentar.";
        select.value = "";
        panel.hidden = true;
      }
    }
  }

  athletePreviewRefreshers.set(panel, show);
  select.addEventListener("change", () => {
    tab = "home";
    period = "week";
    week = 0;
    day = null;
    view = undefined;
    show();
  });
  panel.addEventListener("submit", event => {
    event.preventDefault();
    event.stopPropagation();
  });
  panel.addEventListener("change", event => {
    event.stopPropagation();
    if (event.target.matches("input[name=planView]")) {
      view = event.target.value;
      show();
    }
  });
  panel.addEventListener("click", event => {
    event.stopPropagation();
    const control = event.target.closest("button");
    if (!control || control.disabled) return;
    const { previewTab, planWeekChange, planDay, progressPeriod } = control.dataset;
    if (previewTab) tab = previewTab;
    else if (planWeekChange) {
      week += Number(planWeekChange);
      day = null;
    } else if (planDay) day = planDay;
    else if (progressPeriod) period = progressPeriod;
    else return;
    show();
  });
  TF.developerAthletes().then(athletes => {
    if (!isCurrent()) return;
    select.replaceChildren(new Option("Seleccioná un usuario", ""));
    for (const athlete of athletes) {
      const name = athlete.full_name || "Cuenta sin nombre";
      const option = new Option(`${name} · ${groupName(athlete.group_number)}`, athlete.id);
      select.add(option);
    }
    select.disabled = !athletes.length;
    if (!athletes.length) status.textContent = "No hay usuarios activos para consultar.";
  }).catch(() => {
    if (!isCurrent()) return;
    select.replaceChildren(new Option("Usuarios no disponibles", ""));
    status.textContent = "No se pudo cargar la lista. Actualizá esta pantalla para reintentar.";
  });
}
