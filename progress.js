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
    <p class="cyan effort-result">✓ Realizado${completion.perceived_effort ? effortScale(completion.perceived_effort) : completion.actual_km == null ? "" : ` · ${workoutKm.format(completion.actual_km)} km`}</p>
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

function workoutDetails(workout, paces, planBlocks = false) {
  if (!workout.description) return "";
  const text = workout.description.trim();
  const segments = text.split(/\s*\+\s*/).map(part => part.match(/^(\d+(?:[.,]\d+)?)\s*kms?\s+(CCS|CCM|CCR)$/i));
  if (segments.length && segments.every(Boolean)) return `<div class="workout-segments">
    ${segments.map(([, km, type]) => {
      const pace = paces?.[type.toLowerCase()];
      return `<div class="row"><span>${safe(km)} km · ${type.toUpperCase()}</span>
        ${pace ? `<b class="cyan">${safe(pace)} min/km</b>` : ""}</div>`;
    }).join("")}</div>`;
  const blocks = text.split(/\r?\n/);
  if (planBlocks && blocks.length > 1) {
    const labels = blocks.map((block, index) => {
      const warmup = block.match(/^(\d+(?:[.,]\d+)?)\s*kms?\s+EC\.?$/i);
      const cooldown = index === blocks.length - 1 && warmup == null && blocks[0].match(/\bEC\.?$/i)
        && block.match(/^(\d+(?:[.,]\d+)?)\s*kms?\s+reg\.?$/i);
      if (warmup) return `Entrada en calor · ${warmup[1]} km`;
      if (cooldown) return `Vuelta a la calma · ${cooldown[1]} km`;
      return block;
    });
    return `<ul class="plan-session-blocks">${labels.map(label => `<li>${safe(label)}</li>`).join("")}</ul>`;
  }
  return `<p class="workout-description">${safe(workout.description)}</p>`;
}

const genericWorkoutTitles = new Set(["entrenamiento", "carrera continua", "series", "regenerativo"]);

function workoutDisplayTitle(workout) {
  const { title, description, workout_date: date, is_rest: isRest } = workout;
  if (isRest || !description || !genericWorkoutTitles.has(normalizePlanLabel(title))) return title;

  const lines = description.split(/\r?\n/);
  const notes = lines.findIndex(line => importedPlanNote.test(line.trim()));
  const parts = notes < 0 ? lines : lines.slice(0, notes);
  const day = new Date(date + "T00:00:00Z").getUTCDay();
  const weekday = importedPlanWeekdays[(day + 6) % 7];
  return importedWorkoutTitle(parts, weekday, false);
}

function workoutCards(workouts, today, { home = false, paces, planBlocks = false } = {}) {
  return workouts.map(workout => {
    const day = workoutDayLabel.format(new Date(workout.workout_date + "T00:00:00Z"));
    if (workout.is_vacation_run) return `<article><small>${day}</small><h2>Carrera de vacaciones</h2>${vacationRunCard(workout.workout_date, today, workout)}</article>`;
    if (workout.is_rest) return `<article><small>${day}</small><h2>Día de descanso</h2></article>`;
    return `
      <article${home ? ' class="home-workout"' : ""}>
        <small${home ? ' class="cyan"' : ""}>${home ? "ENTRENAMIENTO DE HOY" : day}</small>
        <h2>${safe(workoutDisplayTitle(workout))}</h2>
        ${workout.planned_km == null ? "" : home
          ? `<p class="home-total">total: <strong>${workoutKm.format(workout.planned_km)}km</strong></p>`
          : `<p class="muted">${workoutKm.format(workout.planned_km)} km planificados</p>`}
        ${home || planBlocks ? agendaStripe(workout) : ""}
        ${workoutDetails(workout, paces, home || planBlocks)}
        ${workoutActions(workout, today)}
      </article>`;
  }).join("");
}

const planViews = {
  today: "Entrenamiento del día",
  agenda: "Agenda semanal"
};
let selectedPlanDay = null;
let planWeekOffset = 0;
let openPlanWorkout = null;
let planWeekData = null;
const planViewSaves = new WeakSet();
const planDayNames = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function planIntensity(workout, title) {
  const label = normalizePlanLabel(title);
  const lines = (workout.description ?? '').split(/\r?\n/);
  const notes = lines.findIndex(line => importedPlanNote.test(line.trim()));
  const blocks = notes < 0 ? lines : lines.slice(0, notes);
  const text = normalizePlanLabel([title, ...blocks].join(' '));
  const paces = new Set(text.match(/\b(?:ccs|ccm|ccr)\b/g));
  if (/^variaciones continuas de ritmo/.test(label)) return 'green-yellow-red';
  if (label.startsWith('fondo') && paces.size === 3) return 'yellow-red';
  if (/\bseries\b/.test(label)) {
    const repetitions = blocks.flatMap(block => block.split(/\s*\+\s*/))
      .filter(block => /\d+\s*[x×]\s*\d+/i.test(block));
    const hasPace = repetitions.some(block => /\b(?:\d{1,2}:[0-5]\d|cc[smr]r?)\b|\d{1,2}['′]\s*[0-5]\d/i.test(block));
    return hasPace ? 'green-red' : /\bprogresiv[oa]s?\b/.test(text) ? 'green-yellow' : '';
  }
  if (label.startsWith('fondo') && paces.size === 1 && paces.has('ccs')) return 'green-yellow';
  if (/\b(?:suave|regenerativ[oa])\b/.test(label)) return 'green';
  return '';
}
function agendaStripe(workout) {
  const title = workoutDisplayTitle(workout);
  const level = planIntensity(workout, title);
  const labels = {green:'Suave', 'green-yellow-red':'Suave, moderado e intenso',
    'green-red':'Suave a intenso', 'yellow-red':'Moderado a intenso',
    'green-yellow': /^fondo\b/i.test(title) ? 'Fondo continuo con tiempo acumulado' : 'Suave a moderado'};
  const bar = level ? '<span class="agenda-stripe ' + level + '" role="img" aria-label="' + labels[level] + '"></span>' : '';
  return bar;
}

function planScreen(workouts, today, start, end, savedView, paces, {
  selectedDay = selectedPlanDay, openWorkout = openPlanWorkout, savingView = planViewSaves.has(currentProfile)
} = {}) {
  const view = Object.hasOwn(planViews, savedView) ? savedView : "today";
  const todayKey = workoutDateKey(today);
  const grouped = new Map();
  for (const workout of workouts) {
    const sessions = grouped.get(workout.workout_date) ?? [];
    sessions.push(workout);
    grouped.set(workout.workout_date, sessions);
  }
  const days = planDayNames.map((short, index) => {
    const date = addWorkoutDays(start, index);
    const key = workoutDateKey(date);
    return { short, date, key, workouts: grouped.get(key) ?? [] };
  });
  const selected = days.find(day => day.key === selectedDay) ?? days.find(day => day.key === todayKey) ?? days[0];
  const header = `
    <div class="row plan-heading"><h1>Mi plan</h1>
      <details class="plan-view-picker">
        <summary>${profileIcon("layout-grid")} Cambiar vista</summary>
        <fieldset id="planViewOptions" ${savingView ? "disabled" : ""}><legend class="plan-visually-hidden">Vista del plan</legend>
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

  if (view === "agenda") return header + `<article class="plan-agenda">
    ${days.map(day => {
      const label = `${day.short} ${day.date.getUTCDate()}`;
      if (!day.workouts.length) return `<div class="plan-agenda-row"><small>${label}</small>
        ${isVacationDay(day.key) ? vacationRunCard(day.key, todayKey) : '<span class="muted">Sin entrenamiento</span>'}</div>`;
      return day.workouts.map(workout => {
        if (workout.is_vacation_run) return `<div class="plan-agenda-row"><small>${label}</small>${vacationRunCard(day.key, todayKey, workout)}</div>`;
        if (workout.is_rest) return `<div class="plan-agenda-row"><small>${label}</small><span>Descanso</span></div>`;
        const distance = workout.planned_km != null ? workoutKm.format(workout.planned_km) + " km"
          : /\s+o\s+/i.test(workout.description ?? "") ? "A elección" : "";
        const isOpen = openWorkout ? openWorkout === workout.id : day === selected;
        return `<details name="foster-plan-agenda" data-plan-workout="${safe(workout.id)}" ${isOpen ? "open" : ""}>
          <summary class="plan-agenda-row"><small>${label}</small>
            <b>${safe(workoutDisplayTitle(workout))}</b><span class="cyan">${distance} ›</span></summary>
          <div class="plan-agenda-session">
            ${agendaStripe(workout)}
            ${workoutDetails(workout, paces, true)}
            ${workoutActions(workout, todayKey)}
          </div></details>`;
      }).join("");
    }).join("")}
  </article>`;

  return header + `<div class="plan-weekstrip" role="group" aria-label="Días del plan">
    ${days.map(day => `<button type="button" data-plan-day="${day.key}" aria-pressed="${day === selected}">
      <small>${day.short}</small><b>${day.date.getUTCDate()}</b></button>`).join("")}
  </div>` + (selected.workouts.length ? workoutCards(selected.workouts, todayKey, { paces, planBlocks: true })
    : isVacationDay(selected.key) ? `<article>${vacationRunCard(selected.key, todayKey)}</article>`
    : '<article class="muted">Sin entrenamiento asignado para este día.</article>');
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
  const reset = `<article>
    <form data-reset-progress>
      <button type="submit" class="link">Reiniciar mi progreso</button>
      <p class="muted">Borra las marcas de entrenamientos completados y los kilómetros registrados de tu cuenta.</p>
      <p class="muted" role="status" hidden></p>
    </form>
  </article>`;
  if (!workouts.length) return header +
    '<article class="muted">No hay entrenamientos planificados para este período.</article>' + reset;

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
    </article>` + reset;
}

const raceFullDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "UTC" });

function cleanNextRace(value) {
  const name = typeof value?.name === "string" ? value.name.trim() : "";
  const date = typeof value?.date === "string" ? value.date : "";
  const distance = typeof value?.distance === "string" ? value.distance.trim() : "";
  if (!name || name.length > 80 || distance.length > 24 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(date + "T00:00:00Z");
  if (!Number.isFinite(+parsed) || workoutDateKey(parsed) !== date) return null;
  return { name, date, distance };
}

function nextRaceCard(value, today) {
  const race = cleanNextRace(value);
  const date = race ? new Date(race.date + "T00:00:00Z") : null;
  const remaining = date ? Math.round((date - today) / 86400000) : null;
  return `<article aria-labelledby="nextRaceHeading">
    <div class="row race-heading">
      <h2 id="nextRaceHeading"><span class="race-icon" aria-hidden="true">🏅</span>Mi próxima carrera</h2>
      <button type="button" class="link" data-open-next-race>${race ? "Editar" : "Agregar"}</button>
    </div>
    ${race ? `<div class="race-summary">
      <div><strong>${safe(race.name)}</strong><small class="muted">${raceFullDate.format(date)}${race.distance ? " · " + safe(race.distance) : ""}</small></div>
      <div class="race-count"><b>${remaining > 0 ? remaining : remaining === 0 ? "Hoy" : "Ya pasó"}</b>
        ${remaining > 0 ? `<small>${remaining === 1 ? "día para la carrera" : "días para la carrera"}</small>` : ""}
      </div></div>` : ""}
    <dialog id="nextRaceDialog" class="effort-dialog" aria-labelledby="nextRaceDialogTitle">
      <form id="nextRaceForm" class="race-form">
        <h2 id="nextRaceDialogTitle">Mi próxima carrera</h2>
        <label>Nombre <input name="raceName" required maxlength="80" value="${safe(race?.name)}"></label>
        <label>Fecha <input name="raceDate" type="date" required value="${safe(race?.date)}"></label>
        <label>Distancia (opcional) <input name="raceDistance" maxlength="24" placeholder="Ej. 10 km" value="${safe(race?.distance)}"></label>
        <p class="muted" role="status" hidden></p>
        <div class="row effort-actions"><button class="link" type="button" data-close-next-race>Cancelar</button>
          <button class="primary" type="submit">Guardar carrera</button></div>
      </form>
    </dialog>
  </article>`;
}

function birthdayGreeting(birthDate, todayKey, name) {
  if (typeof birthDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate) ||
      birthDate > todayKey || birthDate.slice(5) !== todayKey.slice(5)) return "";
  return `<article class="birthday-card">
    <span class="race-icon" aria-hidden="true">🎂</span>
    <div><h2>¡Feliz cumpleaños, ${name}!</h2><p>Que tengas un gran día. ¡Te saluda todo Team Foster!</p></div>
  </article>`;
}

function athleteHomeScreen(profile, workouts, today, weekEnd, duesPending, paces) {
  const todayKey = workoutDateKey(today);
  const todayWorkouts = workouts.filter(workout => workout.workout_date === todayKey);
  const training = todayWorkouts.filter(workout => !workout.is_rest && !workout.is_vacation_run);
  const vacationRun = todayWorkouts.find(workout => workout.is_vacation_run);
  const next = workouts.find(workout => workout.workout_date > todayKey && !workout.is_rest && !workout.is_vacation_run);
  const weekly = workouts.filter(workout => workout.workout_date <= weekEnd && !workout.is_rest && !workout.is_vacation_run);
  const { planned, actual, completed } = workoutTotals(weekly);
  const percent = weekly.length ? Math.floor(completed / weekly.length * 100) : 0;
  const color = percent === 100 ? "#50D990" : percent >= 40 ? "#FFD166" : "#FF7777";
  const name = safe(profile.full_name?.trim().split(/\s+/)[0] || "atleta");
  const nextSession = next ? `
    <p class="home-next"><small>Próximo entrenamiento · ${workoutDayLabel.format(new Date(next.workout_date + "T00:00:00Z"))}</small><br>
    <b>${safe(workoutDisplayTitle(next))}${next.planned_km == null ? "" : ` · ${workoutKm.format(next.planned_km)} km`}</b></p>` : "";

  return `
    <h1 class="home-greeting">Hola, ${name}</h1>
    <p class="muted home-date">${workoutDayLabel.format(today)}</p>
    ${birthdayGreeting(profile.birth_date, todayKey, name)}
    ${training.length ? workoutCards(training, todayKey, { home: true, paces }) : `
      <article class="home-workout">
        <small class="cyan">HOY</small>
        <h2 class="home-rest-title">${isVacationDay(todayKey) && !training.length ? '<span class="home-rest-icon" aria-hidden="true">🏖️</span>Vacaciones' : todayWorkouts.some(workout => workout.is_rest) ? '<span class="home-rest-icon" aria-hidden="true">☾</span>Día de descanso' : "Sin entrenamiento asignado"}</h2>
        ${isVacationDay(todayKey) && !training.length ? vacationRunCard(todayKey, todayKey, vacationRun) : ""}
        ${nextSession}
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
    ${nextRaceCard(profile.nextRace, today)}
    ${duesPending ? `
      <article class="row home-notice">
        <span>Tu abono mensual está pendiente</span>
        <button type="button" class="link" onclick="go(3)">Ver abono ›</button>
      </article>` : ""}
  `;
}

const effortOptions = [
  ["#39ba76", "Muy suave"], ["#a4ce50", "Suave"], ["#efc445", "Moderado"],
  ["#f09249", "Intenso"], ["#eb6266", "Muy intenso"]
];

function effortScale(effort) {
  const selected = effortOptions[Number(effort) - 1];
  if (!selected) return "";
  return `<span aria-hidden="true">·</span><span class="effort-result-scale" role="img"
    aria-label="Esfuerzo percibido: ${selected[1]}">${effortOptions.map(([color], index) =>
      `<span class="effort-result-color${index + 1 === Number(effort) ? " selected" : ""}" style="background:${color}"></span>`
    ).join("")}</span>`;
}

function isVacationDay(date) {
  return date >= "2026-12-07" && date <= "2026-12-20";
}

function vacationRunCard(date, today, workout) {
  if (workout) {
    const completion = workoutCompletion(workout);
    return `<p class="cyan effort-result">✓ Realizado${effortScale(completion.perceived_effort)} · ${workoutKm.format(completion.actual_km)} km</p>`;
  }
  if (date > today) return '<span class="muted">Vacaciones</span>';
  return `<form data-vacation-day="${safe(date)}">
    <button class="link" type="submit">Vacaciones. ¿Corriste?</button>
    <p class="muted" role="status" hidden></p>
  </form>`;
}

function requestWorkoutEffort(vacation) {
  const dialog = document.createElement("dialog");
  dialog.className = "effort-dialog";
  dialog.setAttribute("aria-labelledby", "workout-effort-title");
  dialog.innerHTML = `<form method="dialog">
    <h2 id="workout-effort-title">${vacation ? "Registrar carrera" : "Esfuerzo percibido"}</h2>
    ${vacation ? '<label>Kilómetros recorridos <input name="distance" inputmode="decimal" placeholder="Ej. 6,5" required></label>' : ""}
    <p class="muted">¿Qué tan exigente te resultó el entrenamiento?</p>
    <fieldset aria-label="Escala de esfuerzo de 1 a 5">
      ${effortOptions.map(([color,label],index) => `<label class="effort-option" style="--effort:${color}">
        <input type="radio" name="effort" value="${index + 1}" required><b>${index + 1}</b><span>${label}</span>
      </label>`).join("")}
    </fieldset>
    <div class="row effort-actions"><button type="button" class="link">Cancelar</button>
      <button class="primary" type="submit">${vacation ? "Guardar carrera" : "Completar"}</button></div>
  </form>`;
  return new Promise(resolve => {
    let entry;
    const form = dialog.querySelector("form");
    const distanceField = form.elements.namedItem("distance");
    distanceField?.addEventListener("input", () => distanceField.setCustomValidity(""));
    form.querySelector('[type="button"]').addEventListener("click", () => dialog.close());
    form.addEventListener("submit", event => {
      event.preventDefault();
      const rawDistance = distanceField?.value.trim();
      const distance = rawDistance == null ? null : Number(rawDistance.replace(",", "."));
      if (distanceField && (!/^[0-9]+(?:[.,][0-9]{1,2})?$/.test(rawDistance) || distance <= 0 || distance > 999999.99)) {
        distanceField.setCustomValidity("Ingresá una distancia mayor que cero, con hasta dos decimales.");
        distanceField.reportValidity();
        return;
      }
      entry = { effort: Number(new FormData(form).get("effort")), distance };
      dialog.close();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(entry);
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  });
}

async function submitWorkout(event) {
  const form = event.target;
  if (form.hasAttribute("data-reset-progress")) {
    event.preventDefault();
    if (!window.confirm("¿Reiniciar todo tu progreso? Se borrarán las marcas y kilómetros registrados.")) return;
    const profile = currentProfile;
    const status = form.querySelector('[role="status"]');
    const button = form.querySelector("button");
    button.disabled = true;
    status.hidden = false;
    status.textContent = "Reiniciando…";
    try {
      await TF.resetWorkoutProgress(profile.id);
      if (form.isConnected && currentProfile === profile) {
        await render();
        const result = document.querySelector('[data-reset-progress] [role="status"]');
        if (result) {
          result.hidden = false;
          result.textContent = "Progreso reiniciado.";
        }
      }
    } catch {
      status.textContent = "No se pudo reiniciar el progreso. Reintentá.";
    } finally {
      button.disabled = false;
    }
    return;
  }
  if (!form.dataset.workoutId && !form.dataset.vacationDay) return;
  event.preventDefault();
  const profile = currentProfile;
  openPlanWorkout = form.closest("[data-plan-workout]")?.dataset.planWorkout ?? openPlanWorkout;
  const distanceField = new FormData(form).get("distance");
  const status = form.querySelector('[role="status"]');
  const button = form.querySelector("button");
  button.disabled = true;
  const needsEffort = distanceField === null;
  let entry;
  if (needsEffort) {
    entry = await requestWorkoutEffort(Boolean(form.dataset.vacationDay));
    if (!entry || currentProfile !== profile || !form.isConnected) {
      button.disabled = false;
      return;
    }
  }
  status.hidden = false;
  status.textContent = "Guardando…";
  try {
    if (form.dataset.vacationDay) {
      await TF.saveVacationRun(profile.id, form.dataset.vacationDay, entry.distance, entry.effort);
    } else {
      await TF.saveWorkoutCompletion(profile.id, form.dataset.workoutId, distanceField, needsEffort, entry?.effort);
    }
    if (currentProfile === profile) {
      planWeekData = null;
      if (form.isConnected || page === 1) await render();
    }
  } catch {
    status.textContent = "No se pudo guardar el entrenamiento. Reintentá.";
  } finally {
    button.disabled = false;
  }
}
