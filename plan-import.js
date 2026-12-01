const normalizePlanLabel = text => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const importedPlanWeekdays = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"];

function estimatedPlanDistance(lines) {
  const text = normalizePlanLabel(lines.join(" + "));
  if (/\b(?:o|alternativa)\b|recuperaci[oó]n.*\bm\b|\bx\s*\d+\s*(?:m\s*)?regenerativos/.test(text)) return null;
  const km = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*kms?\b/g)];
  const repeats = [...text.matchAll(/(\d+)\s*[x×]\s*(\d+)\b(?![\d:])/g)];
  if (!km.length && !repeats.length) return null;
  const distance = km.reduce((sum, match) => sum + Number(match[1].replace(",", ".")), 0) +
    repeats.reduce((sum, match) => sum + Number(match[1]) * Number(match[2]) / 1000, 0);
  return Math.round(distance * 100) / 100;
}

function importPlanText(text, expectedStart, expectedGroup) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const headerPattern = /^semana\s+del\s+(\d{1,2})(?:\/(\d{1,2}))?\s+(?:al|a)\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s*$/i;
  const headers = lines.map(line => line.match(headerPattern)).filter(Boolean);
  if (headers.length !== 1) throw new Error("Pegá un plan completo por vez, desde su encabezado «Semana del…».");
  const [, firstDay, firstMonth, lastDay, lastMonth, explicitYear] = headers[0];
  const year = Number(explicitYear || expectedStart.slice(0, 4));
  const month = Number(firstMonth || lastMonth);
  const day = Number(firstDay);
  const start = new Date(Date.UTC(year, month - 1, day));
  const endYear = Number(lastMonth) < month ? year + 1 : year;
  const end = new Date(Date.UTC(endYear, Number(lastMonth) - 1, Number(lastDay)));
  const duration = Math.round((end - start) / 86400000) + 1;
  const key = workoutDateKey(start);
  if (start.getUTCMonth() + 1 !== month || start.getUTCDate() !== day ||
      end.getUTCMonth() + 1 !== Number(lastMonth) || end.getUTCDate() !== Number(lastDay) ||
      ![7, 14].includes(duration)) {
    throw new Error("Revisá las fechas del encabezado. El plan debe abarcar 7 o 14 días.");
  }
  if (key !== expectedStart) throw new Error("Este plan empieza el " + key.split("-").reverse().join("/") +
    ". Seleccioná esa fecha en Planes y volvé a pegar el texto.");
  if (start.getUTCDay() !== 1) throw new Error("El plan copiado debe comenzar un lunes.");
  const group = lines.map(line => normalizePlanLabel(line).match(/^grupo\s+(iniciacion|[1-6])(?:\b|\s)/)).find(Boolean);
  if (group && (group[1] === "iniciacion" ? 0 : Number(group[1])) !== expectedGroup) {
    throw new Error("El grupo del texto no coincide con el grupo abierto.");
  }

  const days = new Map();
  const assignments = [];
  let weekday = -1;
  let isAerobic = false;
  for (const line of lines) {
    const normalized = normalizePlanLabel(line);
    if (/^ritmos aerobicos\b/.test(normalized)) {
      isAerobic = true;
      continue;
    }
    if (isAerobic) {
      if (/^ccs\s*\/\s*ccm\s*\/\s*ccr$/i.test(line)) continue;
      const match = line.match(/^(.+?)\s+(\d{1,2}:[0-5]\d)\s*\/\s*(\d{1,2}:[0-5]\d)\s*\/\s*(\d{1,2}:[0-5]\d)\s*$/);
      if (!match) throw new Error("No se pudo leer esta fila de ritmos: " + line);
      const [, aliases, ccs, ccm, ccr] = match;
      aliases.split("/").map(alias => alias.trim()).filter(Boolean).forEach(alias =>
        assignments.push({ alias, paces: { ccs, ccm, ccr } }));
      continue;
    }
    const dayIndex = importedPlanWeekdays.indexOf(normalized.replace(/:$/, ""));
    if (dayIndex !== -1) {
      weekday = dayIndex;
      if (days.has(weekday)) throw new Error("El texto repite " + line + ". Pegá un solo plan.");
      days.set(weekday, []);
    } else if (weekday !== -1) {
      days.get(weekday).push(line);
    }
  }

  const result = [];
  for (const [index, block] of days) {
    const sections = [[], []];
    const prefix = [];
    let sharedNotes = [];
    let week = null;
    let hasMarkers = false;
    for (const line of block) {
      const marker = normalizePlanLabel(line).match(/^semana\s*([12])\s*:?$/);
      if (marker) {
        hasMarkers = true;
        week = Number(marker[1]) - 1;
      } else if (/^\d+\s*\/\s*\d+(?:\s+.*)?$/.test(line)) {
        sharedNotes.push(line);
      } else if (sharedNotes.length) {
        sharedNotes.push(line);
      } else if (week == null) {
        prefix.push(line);
      } else {
        sections[week].push(line);
      }
    }
    const copies = duration / 7;
    for (let i = 0; i < copies; i++) {
      const parts = hasMarkers ? (sections[i].length ? [...prefix, ...sections[i]] : []) : prefix;
      if (!parts.length) continue;
      const isRest = parts.every(line => /^descanso[.!]?$/i.test(line));
      const workout = parts.join("\n");
      const title = isRest ? "Descanso"
        : /\d+\s*[x×]\s*\d+/.test(workout) ? "Series"
        : /\b(?:reg|regenerativ[oa])\b/i.test(workout) ? "Regenerativo"
        : /\b(?:CCS|CCM|CCR)\b/i.test(workout) ? "Carrera continua" : "Entrenamiento";
      result.push({ day_index: index + i * 7, title, is_rest: isRest,
        description: isRest ? null : [...parts, ...sharedNotes].join("\n"),
        planned_km: isRest ? null : estimatedPlanDistance(parts) });
    }
  }
  if (!result.length) throw new Error("No encontré días y entrenamientos en el texto.");
  return { duration, days: result.sort((a, b) => a.day_index - b.day_index), assignments };
}

function previewPlanImport(form) {
  const status = form.querySelector("[data-import-status]");
  const assignments = form.querySelector("[data-import-assignments]");
  let parsed;
  try {
    parsed = importPlanText(form.querySelector("[data-plan-import-text]").value, planAdminStart, planAdminGroup);
  } catch (error) {
    status.textContent = error.message;
    return;
  }
  if (!window.confirm("¿Reemplazar en este formulario los días cargados por los del texto?")) return;

  form.elements.duration.value = String(parsed.duration);
  updateAdminPlanDuration(form);
  const byIndex = new Map(parsed.days.map(day => [day.day_index, day]));
  form.querySelectorAll("[data-index]").forEach(row => {
    const day = byIndex.get(Number(row.dataset.index));
    row.querySelector('[name="rest"]').checked = !!day?.is_rest;
    row.querySelector('[name="title"]').value = day?.is_rest ? "" : day?.title ?? "";
    row.querySelector('[name="km"]').value = day?.planned_km ?? "";
    row.querySelector('[name="description"]').value = day?.description ?? "";
    row.querySelector("summary small").textContent = day?.title ?? "Sin cargar";
  });

  const people = [...form.querySelectorAll("[data-plan-member]")];
  assignments.replaceChildren();
  parsed.assignments.forEach(({ alias, paces }) => {
    const matches = people.filter(person =>
      [person.dataset.name, person.dataset.alias].some(name => name && normalizePlanLabel(name) === normalizePlanLabel(alias)));
    const label = document.createElement("label");
    label.className = "plan-import-alias";
    label.textContent = `${alias} · ${paces.ccs} / ${paces.ccm} / ${paces.ccr}`;
    const select = document.createElement("select");
    select.dataset.importPaces = JSON.stringify(paces);
    select.add(new Option("Elegir atleta", ""));
    people.forEach(person => select.add(new Option(person.dataset.name, person.dataset.planMember)));
    select.add(new Option("Omitir de esta importación", "__ignore"));
    select.value = matches.length === 1 ? matches[0].dataset.planMember : "";
    label.appendChild(select);
    assignments.appendChild(label);
  });
  status.textContent = `${parsed.days.length} días preparados. Revisá las distancias y los alias antes de guardar o publicar.`;
}
