const workoutDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit"
});
const workoutDayLabel = new Intl.DateTimeFormat("es-AR", {
  timeZone: "UTC", weekday: "long", day: "numeric", month: "long"
});
const workoutRangeLabel = new Intl.DateTimeFormat("es-AR", {
  timeZone: "UTC", day: "numeric", month: "short", year: "numeric"
});
const workoutMonthLabel = new Intl.DateTimeFormat("es-AR", {
  timeZone: "UTC", month: "short"
});
const workoutMonthHeading = new Intl.DateTimeFormat("es-AR", {
  timeZone: "UTC", month: "long", year: "numeric"
});
const workoutKm = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
let progressPeriod = "week";

function workoutDateKey(date) {
  return date.toISOString().slice(0, 10);
}

function workoutToday() {
  const parts = Object.fromEntries(workoutDateFormat.formatToParts(new Date())
    .filter(part => part.type !== "literal").map(part => [part.type, part.value]));
  return new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00Z`);
}

function addWorkoutDays(date, days) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function workoutRange(period, today = workoutToday()) {
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();
  if (period === "year") return [new Date(Date.UTC(year, 0, 1)), new Date(Date.UTC(year, 11, 31))];
  if (period === "month") return [new Date(Date.UTC(year, month, 1)), new Date(Date.UTC(year, month + 1, 0))];
  const monday = addWorkoutDays(today, -((today.getUTCDay() + 6) % 7));
  return [monday, addWorkoutDays(monday, 6)];
}

function workoutCompletion(workout) {
  const completion = workout.workout_completions;
  return Array.isArray(completion) ? completion[0] : completion;
}

function workoutActions(workout, today) {
  const completion = workoutCompletion(workout);
  const key = safe(workout.id);
  if (completion) return `
    <p class="cyan">✓ Realizado${completion.actual_km == null ? "" : ` · ${workoutKm.format(completion.actual_km)} km`}</p>
    <details>
      <summary>Corregir kilómetros</summary>
      <form data-workout-id="${key}">
        <p><label>Kilómetros realizados
          <input name="distance" type="number" inputmode="decimal" min="0" max="999999.99"
            step="0.01" value="${safe(completion.actual_km ?? "")}" required>
        </label></p>
        <button class="primary" type="submit">Guardar kilómetros</button>
        <p class="muted" role="status" hidden></p>
      </form>
    </details>`;
  if (workout.workout_date > today) return "";
  return `
    <form data-workout-id="${key}">
      <button class="primary" type="submit">Marcar como realizado</button>
      <p class="muted" role="status" hidden></p>
    </form>`;
}

function workoutDetails(workout, paces) {
  if (!workout.description) return "";
  const text = workout.description.trim();
  const segments = text.split(/\s*\+\s*/).map(part => part.match(/^(\d+(?:[.,]\d+)?)\s*kms?\s+(CCS|CCM|CCR)$/i));
  if (segments.length && segments.every(Boolean)) return `<div class="workout-segments">
    ${segments.map(([, km, type]) => {
      const pace = paces?.[type.toLowerCase()];
      return `<div class="row"><span>${safe(km)} km · ${type.toUpperCase()}</span>
        ${pace ? `<b class="cyan">${safe(pace)} min/km</b>` : ""}</div>`;
    }).join("")}</div>`;
  return `<p class="workout-description">${safe(workout.description)}</p>`;
}

function workoutCards(workouts, today, { home = false, paces } = {}) {
  return workouts.map(workout => {
    const day = workoutDayLabel.format(new Date(workout.workout_date + "T00:00:00Z"));
    if (workout.is_rest) return `<article><small>${day}</small><h2>Día de descanso</h2></article>`;
    return `
      <article${home ? ' class="home-workout"' : ""}>
        <small${home ? ' class="cyan"' : ""}>${home ? "ENTRENAMIENTO DE HOY" : day}</small>
        <h2>${safe(workout.title)}</h2>
        ${workout.planned_km == null ? "" : home
          ? `<p class="home-total">total: <strong>${workoutKm.format(workout.planned_km)}km</strong></p>`
          : `<p class="muted">${workoutKm.format(workout.planned_km)} km planificados</p>`}
        ${workoutDetails(workout, paces)}
        ${workoutActions(workout, today)}
        ${home ? '<button type="button" class="link home-plan-link" onclick="go(1)">Ver plan semanal ›</button>' : ""}
      </article>`;
  }).join("");
}

const planViews = {
  weekly: "Lista semanal",
  calendar: "Calendario horizontal",
  today: "Hoy destacado"
};
let selectedPlanDay = null;
let planWeekOffset = 0;
let openPlanWorkout = null;
const planDayNames = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function planScreen(workouts, today, start, end, savedView, paces) {
  const view = Object.hasOwn(planViews, savedView) ? savedView : "weekly";
  const todayKey = workoutDateKey(today);
  const days = planDayNames.map((short, index) => {
    const date = addWorkoutDays(start, index);
    const key = workoutDateKey(date);
    return { short, date, key, workouts: workouts.filter(workout => workout.workout_date === key) };
  });
  const selected = days.find(day => day.key === selectedPlanDay) ?? days.find(day => day.key === todayKey) ?? days[0];
  const header = `
    <div class="row plan-heading"><h1>Mi plan</h1>
      <details class="plan-view-picker">
        <summary>${profileIcon("layout-grid")} Editar vista</summary>
        <fieldset id="planViewOptions"><legend class="plan-visually-hidden">Vista del plan</legend>
          ${Object.entries(planViews).map(([key, label]) => `
            <label><input type="radio" name="planView" value="${key}" ${key === view ? "checked" : ""}> ${label}</label>`).join("")}
          <p class="muted" role="status"></p>
        </fieldset>
      </details>
    </div>
    <div class="row plan-week-navigation">
      <button type="button" class="link" aria-label="Semana anterior" data-plan-week-change="-1">‹</button>
      <span class="muted">${workoutRangeLabel.formatRange(start, end)}</span>
      <button type="button" class="link" aria-label="Semana siguiente" data-plan-week-change="1">›</button>
    </div>`;

  function dayRows(day) {
    const label = `${day.short} ${day.date.getUTCDate()}`;
    const dayClass = day.key === todayKey ? " plan-day-today" : "";
    if (!day.workouts.length) return `<article class="plan-day${dayClass}">
      <div class="plan-row"><small>${label}</small><span class="muted">Sin entrenamiento asignado</span></div>
    </article>`;

    return day.workouts.map(workout => {
      const name = workout.is_rest ? "Descanso" : safe(workout.title);
      const distance = workout.planned_km == null ? "" : `${workoutKm.format(workout.planned_km)} km`;
      const row = `<small>${label}</small><b>${name}</b><span class="cyan">${distance}${workout.is_rest ? "" : " ›"}</span>`;
      if (workout.is_rest) return `<article class="plan-day${dayClass}"><div class="plan-row">${row}</div></article>`;
      return `
        <details class="plan-day${dayClass}" data-plan-workout="${safe(workout.id)}" ${workout.id === openPlanWorkout ? "open" : ""}>
          <summary class="plan-row">${row}</summary>
          <div class="plan-workout-body">
            ${workoutDetails(workout, paces)}
            ${workoutActions(workout, todayKey)}
          </div>
        </details>`;
    }).join("");
  }

  function dayCards(day) {
    return day.workouts.length ? workoutCards(day.workouts, todayKey, { paces })
      : '<article class="muted">Sin entrenamiento asignado para este día.</article>';
  }

  if (view === "calendar") return header + `
    <div class="plan-weekstrip" aria-label="Días de la semana">
      ${days.map(day => `<button type="button" data-plan-day="${day.key}" aria-pressed="${day === selected}">
        <small>${day.short}</small><b>${day.date.getUTCDate()}</b>
      </button>`).join("")}
    </div>
    ${dayCards(selected)}`;
  if (view === "today") {
    const todayDay = days.find(day => day.key === todayKey) ?? days[0];
    return header + dayCards(todayDay) + "<h2>Resto de la semana</h2>" + days.filter(day => day !== todayDay).map(dayRows).join("");
  }
  return header + days.map(dayRows).join("");
}

function progressBuckets(period, start, end) {
  if (period === "year") {
    const year = start.getUTCFullYear();
    return Array.from({ length: 12 }, (_, month) => {
      const from = new Date(Date.UTC(year, month, 1));
      return [from, new Date(Date.UTC(year, month + 1, 0)), workoutMonthLabel.format(from)];
    });
  }
  const buckets = [];
  const days = period === "week" ? 1 : 7;
  for (let from = start; from <= end; from = addWorkoutDays(from, days)) {
    const to = new Date(Math.min(end, addWorkoutDays(from, days - 1)));
    const label = period === "week"
      ? ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"][buckets.length]
      : from.getUTCDate() === to.getUTCDate() ? String(from.getUTCDate()) : `${from.getUTCDate()}–${to.getUTCDate()}`;
    buckets.push([from, to, label]);
  }
  return buckets;
}

function workoutTotals(workouts) {
  return workouts.reduce((total, workout) => {
    const completion = workoutCompletion(workout);
    total.planned += Number(workout.planned_km ?? 0);
    total.actual += Number(completion?.actual_km ?? 0);
    if (completion) total.completed++;
    return total;
  }, { planned: 0, actual: 0, completed: 0 });
}

function progressScreen(workouts, period, start, end) {
  workouts = workouts.filter(workout => !workout.is_rest);
  const rangeLabel = period === "year" ? start.getUTCFullYear()
    : period === "month" ? workoutMonthHeading.format(start)
    : workoutRangeLabel.formatRange(start, end);
  const header = `
    <h1>Mi progreso</h1>
    <div class="tabs" aria-label="Período">
      ${[["week", "Semana"], ["month", "Mes"], ["year", "Año"]].map(([key, label]) =>
        `<button type="button" data-progress-period="${key}" class="${key === period ? "on" : ""}"
          aria-pressed="${key === period}">${label}</button>`).join("")}
    </div>
    <p class="center muted">${rangeLabel}</p>`;
  if (!workouts.length) return header + '<article class="muted">No hay entrenamientos planificados para este período.</article>';

  const { planned, actual, completed } = workoutTotals(workouts);
  const percent = planned > 0 ? Math.round(actual / planned * 100) : null;
  const buckets = progressBuckets(period, start, end).map(([from, to, label]) => {
    const first = workoutDateKey(from);
    const last = workoutDateKey(to);
    return { label, ...workoutTotals(workouts.filter(w => w.workout_date >= first && w.workout_date <= last)) };
  });
  const peak = Math.max(1, ...buckets.map(bucket => Math.max(bucket.planned, bucket.actual)));

  return header + `
    <article>
      <h2>Avance del plan</h2>
      <div class="row">
        <div><strong class="metric">${workoutKm.format(actual)}</strong> / ${workoutKm.format(planned)} km<br><small>Kilómetros realizados</small></div>
        ${percent == null ? "" : `<b class="cyan">${percent} %</b>`}
      </div>
      ${percent == null ? "" : `<div class="progress workout-progress-track" role="progressbar"
        aria-label="Avance en kilómetros" aria-valuenow="${Math.min(100, percent)}" aria-valuetext="${percent} %">
        <i style="width:${Math.min(100, percent)}%"></i></div>`}
      <div class="line"></div>
      <div class="row"><span>Sesiones completadas</span><b>${completed} de ${workouts.length}</b></div>
    </article>
    <article>
      <h2>Kilómetros por ${period === "week" ? "día" : period === "month" ? "semana" : "mes"}</h2>
      <div class="workout-chart">
        ${buckets.map(({ label, planned, actual }) => `
          <div class="workout-chart-column" aria-label="${safe(label)}: ${workoutKm.format(planned)} km planificados, ${workoutKm.format(actual)} km realizados">
            <div class="workout-bars" aria-hidden="true">
              <i style="height:${planned / peak * 100}%"></i>
              <i style="height:${actual / peak * 100}%"></i>
            </div><small aria-hidden="true">${safe(label)}</small>
          </div>`).join("")}
      </div>
      <small class="workout-legend"><span>Planificados</span><span>Realizados</span></small>
    </article>`;
}

function athleteHomeScreen(profile, workouts, today, weekEnd, duesPending, planNotice, paces) {
  const todayKey = workoutDateKey(today);
  const todayWorkouts = workouts.filter(workout => workout.workout_date === todayKey);
  const training = todayWorkouts.filter(workout => !workout.is_rest);
  const next = workouts.find(workout => workout.workout_date > todayKey && !workout.is_rest);
  const weekly = workouts.filter(workout => workout.workout_date <= weekEnd && !workout.is_rest);
  const { planned, actual, completed } = workoutTotals(weekly);
  const percent = weekly.length ? Math.floor(completed / weekly.length * 100) : 0;
  const color = percent === 100 ? "#50D990" : percent >= 40 ? "#FFD166" : "#FF7777";
  const name = safe(profile.full_name?.trim().split(/\s+/)[0] || "atleta");
  const nextSession = next ? `
    <p class="home-next"><small>Próximo entrenamiento · ${workoutDayLabel.format(new Date(next.workout_date + "T00:00:00Z"))}</small><br>
    <b>${safe(next.title)}${next.planned_km == null ? "" : ` · ${workoutKm.format(next.planned_km)} km`}</b></p>` : "";

  return `
    <h1>Hola, ${name}</h1>
    <p class="muted home-date">${workoutDayLabel.format(today)}</p>
    ${training.length ? workoutCards(training, todayKey, { home: true, paces }) : `
      <article class="home-workout">
        <small class="cyan">HOY</small>
        <h2>${todayWorkouts.some(workout => workout.is_rest) ? "Día de descanso" : "Sin entrenamiento asignado"}</h2>
        ${nextSession}
        <button type="button" class="link home-plan-link" onclick="go(1)">Ver plan semanal ›</button>
      </article>`}
    ${training.length && training.every(workoutCompletion) && next
      ? `<article>${nextSession}</article>` : ""}
    ${weekly.length ? `
      <article>
        <h2 class="home-ring-title">Cumplimiento semanal</h2>
        <div class="home-compliance">
          <div class="home-ring" style="--ring-color:${color};--ring-progress:${percent}%">
            <span>${percent} %</span>
          </div>
          <div>
            <b>${completed} de ${weekly.length} sesiones completadas</b>
            <small>${workoutKm.format(actual)} de ${workoutKm.format(planned)} km realizados</small>
            <button type="button" class="link" onclick="go(2)">Ver progreso ›</button>
          </div>
        </div>
      </article>` : ""}
    ${planNotice ? `
      <article class="row home-notice">
        <span>${planNotice === "newPlan" ? "Patricio publicó tu nuevo plan" : "Patricio actualizó tu plan"}</span>
        <button type="button" class="link" onclick="go(1)">Ver plan ›</button>
      </article>` : ""}
    ${duesPending ? `
      <article class="row home-notice">
        <span>Tu cuota está pendiente</span>
        <button type="button" class="link" onclick="go(3)">Ver cuotas ›</button>
      </article>` : ""}
  `;
}

async function submitWorkout(event) {
  const form = event.target;
  if (!form.dataset.workoutId) return;
  event.preventDefault();
  const profile = currentProfile;
  openPlanWorkout = form.closest("[data-plan-workout]")?.dataset.planWorkout ?? openPlanWorkout;
  const distanceField = new FormData(form).get("distance");
  const status = form.querySelector('[role="status"]');
  const button = form.querySelector("button");
  button.disabled = true;
  status.hidden = false;
  status.textContent = "Guardando…";
  try {
    await TF.saveWorkoutCompletion(profile.id, form.dataset.workoutId, distanceField, distanceField === null);
    if (form.isConnected && currentProfile === profile) await render();
  } catch {
    status.textContent = "No se pudo guardar el entrenamiento. Reintentá.";
  } finally {
    button.disabled = false;
  }
}
