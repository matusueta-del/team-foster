const teamCalendarIcon = '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2m-8 3h2"/>';

const calendarFullDate = new Intl.DateTimeFormat("es-AR", {
  weekday: "long", day: "numeric", month: "long", timeZone: "UTC"
});
const calendarMonthDate = new Intl.DateTimeFormat("es-AR", {
  month: "long", year: "numeric", timeZone: "UTC"
});

let currentCalendarRaces = [];
let currentCalendarSuggestions = [];

function calendarDateLabel(race) {
  return race.race_date
    ? calendarFullDate.format(new Date(race.race_date + "T00:00:00Z"))
    : calendarMonthDate.format(new Date(race.race_month + "T00:00:00Z")) + " · Día a confirmar";
}

function calendarCountdown(date, today) {
  if (!date) return "";
  const remaining = Math.round((new Date(date + "T00:00:00Z") - today) / 86400000);
  return remaining === 0 ? "Hoy" : remaining > 0 ? remaining + (remaining === 1 ? " día" : " días") : "";
}

function calendarRaceName(race) {
  return race.name.trim() || ("Carrera en " + race.city).slice(0, 80).trimEnd();
}

function calendarRaceCard(race, today, nextRace) {
  const selected = nextRace?.calendarRaceId === race.id;
  const countdown = calendarCountdown(race.race_date, today);
  const distance = race.distance || 'Carrera';
  const isRosarioRoadRace = /^Rosario(?:,|$)/i.test(race.city)
    && /^(media marat[oó]n ciudad de rosario|marat[oó]n internacional de la bandera)/i.test(race.name);
  const cardDistance = isRosarioRoadRace ? distance.split(" · ")[0] : race.distance;
  const name = race.name.trim();
  const flyer = race.photo && (!name || race.photo.startsWith("/calendar-flyer-"));
  const archive = flyer && /(?:21k|42k)-rosario/.test(race.photo);
  return `<article class="team-race">
    <div class="team-race-cover${flyer ? " team-race-cover--flyer" : ""}" aria-hidden="true">
      ${race.photo ? `<img class="team-race-photo" src="${safe(race.photo)}" alt="" loading="lazy">` : ""}
      ${race.photo && race.cover_title ? `<span class="team-race-wordmark">${safe(race.cover_title)}</span>` : flyer ? "" : race.logo ? `<img class="team-race-logo" src="${safe(race.logo)}" alt="" loading="lazy">` : race.photo ? "" : `<strong>${safe(distance)}</strong>`}
    </div>
    <div class="team-race-body">
      ${name ? `<h2>${safe(name)}</h2>` : ""}
      <p class="team-race-meta"><b>${safe(calendarDateLabel(race))}</b>
      <span>${[cardDistance,race.city].filter(Boolean).map(safe).join(" · ")}</span>
      ${archive ? '<small>Flyer de archivo · 2026</small>' : ""}</p>
      <div class="team-race-actions">
        ${race.race_date ? `<button type="button" class="${selected ? "link" : "primary"}" data-calendar-pick="${safe(race.id)}" ${selected ? "disabled" : ""}>${selected ? "Mi próxima carrera" : "Elegir como próxima"}</button>` : ""}
        ${race.website ? `<a class="link" href="${safe(race.website)}" target="_blank" rel="noopener noreferrer">Sitio oficial ↗</a>` : ""}
        ${countdown ? `<span class="cyan">${countdown}</span>` : ""}
      </div>
    </div>
  </article>`;
}

function teamCalendarScreen(races, today, profile, admin, suggestions = []) {
  currentCalendarRaces = races;
  currentCalendarSuggestions = suggestions;
  return `<div class="row team-race-heading"><h1>${admin ? "Carreras del equipo" : "Calendario"}</h1>
    ${admin ? '<button type="button" class="primary" data-calendar-edit="">Agregar carrera</button>'
      : '<button type="button" class="link team-race-suggest" data-calendar-suggest>Sugerir carrera</button>'}
  </div>
  ${admin ? calendarSuggestionsPanel(suggestions) : ""}
  ${races.length ? races.map(race => admin ? `<article class="team-race-admin">
    <span class="team-race-thumb">${race.logo ? `<img src="${safe(race.logo)}" alt="" loading="lazy">` : "🏁"}</span>
    <div><h2>${safe(calendarRaceName(race))}</h2><small class="muted">${safe(calendarDateLabel(race))}</small></div>
    <button type="button" class="link" data-calendar-edit="${safe(race.id)}" aria-label="Editar ${safe(calendarRaceName(race))}">Editar</button>
  </article>` : calendarRaceCard(race,today,profile.nextRace)).join("") : '<article class="muted">Todavía no hay carreras cargadas.</article>'}`;
}

function calendarSuggestionsPanel(suggestions) {
  if (!suggestions.length) return "";
  return `<section aria-labelledby="calendar-suggestion-heading">
    <h2 id="calendar-suggestion-heading">Sugerencias de atletas</h2>
    ${suggestions.map(item => `<article class="team-race-suggestion row">
      <div><b>${safe(item.name)}</b>
      ${item.proposed_date || item.city ? `<small class="muted">${[
        item.proposed_date && calendarFullDate.format(new Date(item.proposed_date + "T00:00:00Z")),
        item.city
      ].filter(Boolean).map(safe).join(" · ")}</small>` : ""}</div>
      <button type="button" class="link" data-calendar-review="${safe(item.id)}">Revisar</button>
    </article>`).join("")}
  </section>`;
}

function calendarSuggestionForm() {
  return `<form id="teamRaceSuggestion" class="team-race-form">
    <h2 id="team-race-dialog-title">Sugerir carrera</h2>
    <label>Nombre<input name="name" required maxlength="100"></label>
    <label>Fecha (opcional)<input name="date" type="date"></label>
    <label>Ciudad (opcional)<input name="city" maxlength="80"></label>
    <label>Sitio oficial (opcional)<input name="website" type="url" maxlength="500"></label>
    <p class="muted" role="status" hidden></p>
    <div class="row effort-actions"><button type="button" class="link" data-calendar-cancel>Cancelar</button><button type="submit" class="primary">Enviar sugerencia</button></div>
  </form>`;
}

function calendarImageField(race, key) {
  const label = key === "logo" ? "Logo" : "Foto de portada";
  const remove = key === "logo" ? "Quitar logo" : "Quitar portada";
  return `<div class="team-race-image-field">
    <label>${label}<input name="${key}" type="file" accept="image/png,image/jpeg,image/webp"></label>
    ${race?.[key] ? `<div class="row team-race-current-row">
      <img class="team-race-current" src="${safe(race[key])}" alt="">
      <label class="team-race-remove"><input name="remove-${key}" type="checkbox"> ${remove}</label>
    </div>` : ""}
  </div>`;
}

function calendarEditor(race, suggestion) {
  const details = race ?? suggestion;
  const month = race?.race_month ?? suggestion?.proposed_date;
  return `<form id="teamRaceEditor" class="team-race-form" data-race-id="${safe(race?.id)}" data-suggestion-id="${safe(suggestion?.id)}">
    <h2 id="team-race-dialog-title">${race ? "Editar carrera" : suggestion ? "Revisar sugerencia" : "Agregar carrera"}</h2>
    <label>Nombre (opcional con portada)<input name="name" maxlength="100" value="${safe(details?.name)}"></label>
    <label>Texto sobre la portada (opcional)<input name="cover_title" maxlength="100" value="${safe(race?.cover_title)}"></label>
    <div class="team-race-fields">
      <label>Mes<input name="month" type="month" required value="${safe(month?.slice(0,7))}"></label>
      <label>Día (si está confirmado)<input name="date" type="date" value="${safe(race?.race_date ?? suggestion?.proposed_date)}"></label>
    </div>
    <label>Distancias<input name="distance" maxlength="80" placeholder="Ej. 10K · 21K" value="${safe(race?.distance)}"></label>
    <label>Ciudad<input name="city" maxlength="80" required value="${safe(details?.city)}"></label>
    <label>Sitio oficial<input name="website" type="url" maxlength="500" value="${safe(details?.website)}"></label>
    ${["logo","photo"].map(key=>calendarImageField(race,key)).join("")}
    <p class="muted" role="status" hidden></p>
    <div class="row effort-actions"><button type="button" class="link" data-calendar-cancel>Cancelar</button><button type="submit" class="primary">Guardar carrera</button></div>
  </form>`;
}

function calendarPickForm(race) {
  const distances = race.distance.split(" · ").filter(Boolean);
  return `<form id="teamRacePick" data-race-id="${safe(race.id)}" class="team-race-form">
    <h2 id="team-race-dialog-title">Mi próxima carrera</h2>
    <p>${safe(calendarRaceName(race))} · ${safe(calendarDateLabel(race))}</p>
    ${distances.length > 1 ? `<label>Distancia<select name="distance">${distances.map(distance => `<option>${safe(distance)}</option>`).join("")}</select></label>` : ""}
    <p class="muted" role="status" hidden></p>
    <div class="row effort-actions"><button type="button" class="link" data-calendar-cancel>Cancelar</button><button class="primary" type="submit">Confirmar</button></div>
  </form>`;
}

async function resizeCalendarImage(file, logo) {
  if (!file?.size) return undefined;
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Elegí una imagen PNG, JPG o WebP.");
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error("No se pudo abrir la imagen. Probá exportarla como JPG o PNG.");
    }

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No se pudo preparar la imagen en este dispositivo.");
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    const sizes = logo ? [480, 360, 240, 160] : [1000, 800, 600, 400];
    const limit = logo ? 300000 : 500000;
    const format = logo ? "image/webp" : "image/jpeg";

    for (const size of sizes) {
      const scale = Math.min(1, size / longest);
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      if (!logo) {
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.82, 0.68, 0.52]) {
        const result = canvas.toDataURL(format, quality);
        if (/^data:image\/(?:png|jpeg|webp);base64,/.test(result) && result.length <= limit) return result;
        if (result.startsWith("data:image/png;")) break;
      }
    }
    throw new Error("No se pudo comprimir la imagen lo suficiente. Probá con otra foto.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function openCalendarDialog(event) {
  const close = event.target.closest("[data-calendar-cancel]");
  if (close) {
    close.closest("dialog").close();
    return;
  }
  const edit = event.target.closest("[data-calendar-edit]");
  const pick = event.target.closest("[data-calendar-pick]");
  const suggest = event.target.closest("[data-calendar-suggest]");
  const review = event.target.closest("[data-calendar-review]");
  if (!edit && !pick && !suggest && !review) return;
  const id = edit?.dataset.calendarEdit ?? pick?.dataset.calendarPick;
  const race = currentCalendarRaces.find(item => String(item.id) === id);
  const suggestion = review && currentCalendarSuggestions.find(item => String(item.id) === review.dataset.calendarReview);
  if ((pick && !race?.race_date) || (review && !suggestion)) return;
  const dialog = document.getElementById("teamRaceDialog");
  dialog.innerHTML = suggest ? calendarSuggestionForm()
    : pick ? calendarPickForm(race) : calendarEditor(race,suggestion);
  dialog.showModal();
  if (edit || review) {
    dialog.querySelectorAll('input[type="file"]').forEach(input => {
      const remove = dialog.querySelector('input[name="remove-' + input.name + '"]');
      if (!remove) return;
      input.addEventListener("change", () => {
        if (input.files.length) remove.checked = false;
      });
      remove.addEventListener("change", () => {
        if (remove.checked) input.value = "";
      });
    });
  }
}

async function submitCalendarDialog(event) {
  const form = event.target;
  if (!["teamRaceEditor","teamRacePick","teamRaceSuggestion"].includes(form.id)) return;
  event.preventDefault();
  const profile = currentProfile;
  const data = new FormData(form);
  const id = Number(form.dataset.raceId);
  const status = form.querySelector('[role="status"]');
  const save = form.querySelector('[type="submit"]');
  status.hidden = false;
  status.textContent = "Guardando…";
  save.disabled = true;
  let submitted = false;
  try {
    if (form.id === "teamRaceSuggestion") {
      const name = data.get("name").trim();
      const city = data.get("city").trim();
      const website = data.get("website").trim();
      if (!name) throw new Error("Ingresá un nombre para la carrera.");
      if (website && !/^https:\/\//i.test(website)) throw new Error("El sitio oficial debe empezar con https://.");
      await TF.suggestTeamRace({ name, city, website:website || null, proposed_date:data.get("date") || null });
      submitted = true;
      status.textContent = "Sugerencia enviada a Administración.";
      return;
    }
    if (form.id === "teamRaceEditor") {
      const month = data.get("month");
      const date = data.get("date");
      if (date && date.slice(0,7) !== month) throw new Error("El día debe estar dentro del mes elegido.");
      const website = data.get("website").trim();
      if (website && !/^https:\/\//i.test(website)) throw new Error("El sitio oficial debe empezar con https://.");
      const [logo,photo] = await Promise.all([resizeCalendarImage(data.get("logo"),true),resizeCalendarImage(data.get("photo"),false)]);
      const payload = { name:data.get("name").trim(),cover_title:data.get("cover_title").trim(),race_month:month+"-01",race_date:date || null,
        distance:data.get("distance").trim(),city:data.get("city").trim(),website:website || null };
      if (logo || data.has("remove-logo")) payload.logo = logo ?? null;
      if (photo || data.has("remove-photo")) payload.photo = photo ?? null;
      const existing = currentCalendarRaces.find(race => Number(race.id) === id);
      const savedPhoto = Object.hasOwn(payload, "photo") ? payload.photo : existing?.photo;
      if (!payload.city) throw new Error("Completá la ciudad.");
      if (!payload.name && !savedPhoto) throw new Error("Agregá una foto de portada o ingresá un nombre.");
      const suggestionId = Number(form.dataset.suggestionId);
      if (suggestionId) await TF.publishTeamRaceSuggestion(suggestionId,payload);
      else await TF.saveTeamRace(id || null,payload);
    } else {
      const race = currentCalendarRaces.find(item => Number(item.id) === id);
      if (!race?.race_date) throw new Error("La fecha de la carrera todavía no está confirmada.");
      const nextRace = cleanNextRace({name:calendarRaceName(race),date:race.race_date,distance:data.get("distance") ?? race.distance});
      if (!nextRace) throw new Error("Revisá los datos de la carrera antes de guardarla.");
      nextRace.calendarRaceId = race.id;
      await TF.savePreferences(profile.id,"nextRace",nextRace);
      profile.nextRace = nextRace;
    }
    if (currentProfile === profile && form.isConnected) {
      form.closest("dialog").close();
      await render();
    }
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "No se pudo guardar la carrera. Reintentá.";
  } finally {
    save.disabled = submitted;
  }
}
