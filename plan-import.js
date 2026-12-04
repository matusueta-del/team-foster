const normalizePlanLabel = text => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

function matchImportedPlanMember(alias, people) {
  const normalize = value => normalizePlanLabel(value ?? "").replace(/\s+/g, " ");
  const label = normalize(alias);
  if (!label) return "";
  const matches = people.filter(({ dataset }) =>
    normalize(dataset.alias) === label || normalize(dataset.name) === label);
  return matches.length === 1 ? matches[0].dataset.planMember : "";
}

const importedPlanWeekdays = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"];

const importedPlanAlternatives = /\b(?:o|alternativas?|opciones?)\b/;
const importedPlanNote = /^\d+\s*\/\s*\d+(?:\s+.*)?$/;

function estimatedPlanDistance(lines) {
  let text = normalizePlanLabel(lines.join(" + "));
  if (importedPlanAlternatives.test(text)) return null;

  let intervalMeters = 0;
  let hasIntervals = false;
  // An explicit recovery distance in a paired interval is repeated every time.
  text = text.replace(
    /\b(\d+)\s*[x×]\s*(\d+)\s*(?:m(?:ts?)?\b\.?|metros?\b)?\s*(?:(?:progresivos?|fuertes?|rapidos?)\s*)?[x×]\s*(\d+)\s*(?:m(?:ts?)?\b\.?|metros?\b)?\s*(?:regenerativos?|reg\b|suaves?|de\s+recuperacion)\b/g,
    (_, count, work, recovery) => {
      intervalMeters += Number(count) * (Number(work) + Number(recovery));
      hasIntervals = true;
      return " ";
    }
  );
  // Leave unsupported recovery notation for manual review instead of undercounting.
  if (/\brecuperacion\b[^+]*\b(?:m|mts?|metros?)\b|[x×]\s*\d+\s*(?:m(?:ts?)?\.?\s*)?regenerativ/.test(text)) {
    return null;
  }
  text = text.replace(/\b(\d+)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*kms?\b/g, (_, count, distance) => {
    intervalMeters += Number(count) * Number(distance.replace(",", ".")) * 1000;
    hasIntervals = true;
    return " ";
  });
  text = text.replace(/\b(\d+)\s*[x×]\s*(\d+)\b(?![\d:.,])\s*(?!\s*kms?\b)/g, (_, count, meters) => {
    intervalMeters += Number(count) * Number(meters);
    hasIntervals = true;
    return " ";
  });
  if (/(?:\d\s*[x×]|[x×]\s*\d)/.test(text)) return null;

  const km = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*kms?\b/g)];
  if (!km.length && !hasIntervals) return null;
  const distance = km.reduce((sum, match) => sum + Number(match[1].replace(",", ".")), intervalMeters / 1000);
  return Math.round(distance * 100) / 100;
}

const importedPlanHeader = /^(?:(?:semanas?|quincena|plan)\s+)?del\s+(\d{1,2})(?:\s*\/\s*(\d{1,2}))?\s+(?:al|a)\s+(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{4}))?\s*[.:]?$/i;
const importedDayPrefix = /^(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)(?=$|[\s:–—-])\s*[:–—-]?\s*(.*)$/i;
const importedWeekPrefix = /^semana\s*([12])\b\s*[:–—-]?\s*(.*)$/i;

function importedDateRange(header, defaultYear) {
  const [, firstDay, firstMonth, lastDay, lastMonth, explicitYear] = header;
  const year = Number(explicitYear || defaultYear);
  const month = Number(firstMonth || lastMonth);
  const day = Number(firstDay);
  const start = new Date(Date.UTC(year, month - 1, day));
  const endYear = Number(lastMonth) < month ? year + 1 : year;
  const end = new Date(Date.UTC(endYear, Number(lastMonth) - 1, Number(lastDay)));
  const elapsed = Math.round((end - start) / 86400000);
  const endsAtNextMonday = start.getUTCDay() === 1 && end.getUTCDay() === 1 && [7, 14].includes(elapsed);
  const duration = endsAtNextMonday ? elapsed : elapsed + 1;
  if (start.getUTCMonth() + 1 !== month || start.getUTCDate() !== day ||
      end.getUTCMonth() + 1 !== Number(lastMonth) || end.getUTCDate() !== Number(lastDay) ||
      ![7, 14].includes(duration)) {
    throw new Error("Revisá las fechas del encabezado. El plan debe abarcar 7 o 14 días.");
  }
  return { start, end: endsAtNextMonday ? addWorkoutDays(end, -1) : end, duration };
}

function importPlanText(text, expectedStart, expectedGroup, selectedDuration = 14) {
  const dateLines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const headers = dateLines.flatMap((line, index) => {
    const match = line.match(importedPlanHeader);
    return match ? [{ match, index }] : [];
  });
  const ranges = headers.map(({ match }, index) => {
    const first = headers[0].match;
    const defaultYear = Number(first[5] || expectedStart.slice(0, 4));
    const firstMonth = Number(first[2] || first[4]);
    return importedDateRange(match, defaultYear + (index && Number(match[2] || match[4]) < firstMonth ? 1 : 0));
  });
  if (ranges.length > 2 || (ranges.length === 2 && (
    ranges.some(range => range.duration !== 7) ||
    workoutDateKey(addWorkoutDays(ranges[0].end, 1)) !== workoutDateKey(ranges[1].start)
  ))) throw new Error("Encontré planes de distintas fechas. Pegá una quincena o dos semanas consecutivas del mismo grupo.");

  const start = ranges[0]?.start ?? new Date(expectedStart + "T00:00:00Z");
  const key = workoutDateKey(start);
  if (key !== expectedStart) throw new Error("Este plan empieza el " + key.split("-").reverse().join("/") +
    ". Seleccioná esa fecha en Planes y volvé a pegar el texto.");
  if (start.getUTCDay() !== 1) throw new Error("El plan copiado debe comenzar un lunes.");

  const groups = dateLines.flatMap(line => {
    const group = normalizePlanLabel(line).match(/^grupo\s+(iniciacion|[1-6])(?:\b|\s)/);
    return group ? [group[1] === "iniciacion" ? 0 : Number(group[1])] : [];
  });
  if (groups.some(group => group !== expectedGroup)) throw new Error("El grupo del texto no coincide con el grupo abierto.");

  const roster = importedPlanRoster(dateLines);

  if (ranges.length === 2) {
    const first = parsePlanDays(dateLines.slice(0, headers[1].index), 7, 0);
    const second = parsePlanDays(dateLines.slice(headers[1].index), 7, 1);
    return { duration: 14, roster, days: [...first.days, ...second.days],
      assignments: [...first.assignments, ...second.assignments],
      groupPaces: mergeImportedGroupPaces(first.groupPaces, second.groupPaces) };
  }

  const mentionsSecondWeek = dateLines.some(line => /\bsemana\s*2\b/i.test(line));
  const duration = ranges[0]?.duration ?? (mentionsSecondWeek || selectedDuration === 14 ? 14 : 7);
  if (duration === 7 && mentionsSecondWeek) {
    throw new Error("El encabezado abarca una semana, pero el texto incluye Semana 2. Revisá las fechas.");
  }
  return { duration, roster, ...parsePlanDays(dateLines, duration) };
}

function importedPlanRoster(lines) {
  const aliases = new Map();
  let inGroupHeader = false;
  for (const line of lines) {
    if (importedDayPrefix.test(line) || aerobicPaceHeading.test(normalizePlanLabel(line))) break;
    if (/^grupo\s+(?:iniciacion|[1-6])\b/.test(normalizePlanLabel(line))) {
      inGroupHeader = true;
      continue;
    }
    if (!inGroupHeader || !line.includes("/")) continue;
    const entries = line.split("/").map(alias => alias.trim());
    if (!entries.every(alias => /^[\p{L}][\p{L} .’'-]*$/u.test(alias))) continue;
    for (const alias of entries) aliases.set(normalizePlanLabel(alias), alias);
  }
  return [...aliases.values()];
}

function mergeImportedGroupPaces(first, second) {
  if (first && second && JSON.stringify(first) !== JSON.stringify(second)) {
    throw new Error("Encontré ritmos de grupo distintos en el mismo plan. Revisá los valores antes de importar.");
  }
  return first ?? second;
}

function importedWorkoutTitle(parts, weekday, isRest) {
  if (isRest) return "Descanso";
  const workout = normalizePlanLabel(parts.join("\n"));
  if (importedPlanAlternatives.test(workout)) return "Entrenamiento o Carrera";

  const series = /\d+\s*[x×]\s*\d+/.test(workout);
  const recovery = /\b(?:reg|regenerativ[oa])\b/.test(workout);
  const paces = new Set(workout.match(/\b(?:ccs|ccm|ccr)\b/g));
  const onlyEasy = paces.size === 1 && paces.has("ccs") && !series && !recovery;
  if (paces.size === 3) {
    return weekday === "sabado" ? "Fondo con variaciones de ritmo" : "Variaciones continuas de ritmo";
  }
  if (onlyEasy && weekday === "sabado") return "Fondo";
  if (onlyEasy && (weekday === "martes" || weekday === "jueves")) return "Entrenamiento suave";
  if (series) return "Series";
  if (recovery) return "Regenerativo";
  return paces.size ? "Carrera continua" : "Entrenamiento";
}

const aerobicPaceHeading = /^ritmos?(?:\s+(?:aerobicos?|del grupo|comunes?)\b|\s*[:.]?$)/;

function parsePlanDays(dateLines, duration, weekOffset = 0) {
  // A second explicit day/week marker also starts a block when pasted on the same line.
  const lines = dateLines.flatMap(line => line
    .replace(/\s+(?=(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)(?:\s*[:–—-]\s*|\s+)semana\s*[12]\b)/giu, "\n")
    .replace(/\s+(?=ritmos?(?:\s+(?:aer[oó]bicos?|del grupo|comunes?)\b|\s*[:.]?$))/giu, "\n")
    .split("\n")
    .map(block => block.replace(/^[*•_\s]+|[*_\\\s]+$/g, "")));
  const days = new Map();
  const assignments = [];
  let groupPaces;
  let weekday = -1;
  let isAerobic = false;
  let paceOrder = ["ccs", "ccm", "ccr"];
  let labeledGroupPaces;
  for (const line of lines) {
    const normalized = normalizePlanLabel(line);
    const header = normalized.match(/^(ccs|ccm|ccr)\s*[\/–—-]\s*(ccs|ccm|ccr)\s*[\/–—-]\s*(ccs|ccm|ccr)\s*[:.]?$/);
    if (aerobicPaceHeading.test(normalized) || (header && new Set(header.slice(1)).size === 3)) {
      isAerobic = true;
      const labels = (header ? header.slice(1) : normalized.match(/\b(?:ccs|ccm|ccr)\b/g)) ?? [];
      if (labels.length === 3 && new Set(labels).size === 3) paceOrder = labels;
      continue;
    }
    if (isAerobic) {
      if (!line || /^ejemplos?\s*[:.]?$/.test(normalized) ||
          /^(?:ccs|ccm|ccr|ccrr)\s+ritmo\b/.test(normalized) ||
          /^ccrr\s*[:=]?\s*\d{1,2}:[0-5]\d(?:\s*(?:min\s*\/\s*km|\/km))?[.]?$/.test(normalized)) continue;
      const labeled = [...normalized.matchAll(/\b(ccs|ccm|ccr)\s*[:=]?\s*(\d{1,2}:[0-5]\d)(?:\s*(?:min\s*\/\s*km|\/km))?/g)];
      if (labeled.length && !normalized.replace(/\b(?:ccs|ccm|ccr)\s*[:=]?\s*\d{1,2}:[0-5]\d(?:\s*(?:min\s*\/\s*km|\/km))?/g, "").replace(/[\s/,;–—-]/g, "")) {
        labeledGroupPaces ??= {};
        for (const [, key, value] of labeled) labeledGroupPaces[key] = value;
        continue;
      }
      const match = line.match(/^(?:(.+?)\s+)?(\d{1,2}:[0-5]\d)\s*\/\s*(\d{1,2}:[0-5]\d)\s*\/\s*(\d{1,2}:[0-5]\d)\s*$/);
      if (!match) throw new Error("No se pudo leer esta fila de ritmos: " + line);
      const [, aliases, ...values] = match;
      const indexed = Object.fromEntries(paceOrder.map((key, index) => [key, values[index]]));
      const paces = { ccs: indexed.ccs, ccm: indexed.ccm, ccr: indexed.ccr };
      if (aliases) {
        aliases.split("/").map(alias => alias.trim()).filter(Boolean).forEach(alias =>
          assignments.push({ alias, paces }));
      } else {
        groupPaces = mergeImportedGroupPaces(groupPaces, paces);
      }
      continue;
    }
    const dayHeading = line.match(importedDayPrefix);
    if (dayHeading) {
      weekday = importedPlanWeekdays.indexOf(normalizePlanLabel(dayHeading[1]));
      const blocks = days.get(weekday) ?? [];
      blocks.push(dayHeading[2] ? [dayHeading[2]] : []);
      days.set(weekday, blocks);
    } else if (weekday !== -1) {
      days.get(weekday).at(-1).push(line);
    }
  }

  const result = [];
  for (const [index, blocks] of days) {
    const sessions = new Map();
    for (const block of blocks) {
      const sections = new Map();
      const prefix = [];
      const notes = [];
      let week = null;
      let readingNotes = false;
      for (const line of block) {
        const marker = line.match(importedWeekPrefix);
        if (marker) {
          week = duration === 7 ? 0 : Number(marker[1]) - 1;
          if (sections.has(week)) throw new Error("Se repite el mismo día en Semana " + marker[1] + ".");
          sections.set(week, marker[2] ? [marker[2]] : []);
          readingNotes = false;
        } else if (importedPlanNote.test(line) || readingNotes) {
          notes.push(line);
          readingNotes = true;
        } else if (week == null) {
          prefix.push(line);
        } else {
          sections.get(week).push(line);
        }
      }
      if (blocks.length > 1 && prefix.length && !sections.size) {
        throw new Error("Hay un día repetido sin número de semana. Agregá «Semana 1» o «Semana 2».");
      }
      const explicitWeeks = sections.size > 0;
      if (!explicitWeeks) {
        for (let week = 0; week < duration / 7; week++) sections.set(week, []);
      }
      for (const [week, section] of sections) {
        if (explicitWeeks && !section.length) continue;
        const parts = [...prefix, ...section];
        if (!parts.length) continue;
        if (sessions.has(week)) throw new Error("Se repite el mismo día en Semana " + (week + 1 + weekOffset) + ".");
        sessions.set(week, { parts, notes });
      }
    }
    for (const [week, { parts, notes }] of sessions) {
      const isRest = parts.every(line => /^(?:dia de )?descanso[.!;:]?$/.test(normalizePlanLabel(line.replace(/^[*_]+|[*_]+$/g, ""))));
      const title = importedWorkoutTitle(parts, importedPlanWeekdays[index], isRest);
      result.push({ day_index: index + (week + weekOffset) * 7, title, is_rest: isRest,
        description: isRest ? null : [...parts, ...notes].join("\n"),
        planned_km: isRest ? null : estimatedPlanDistance(parts) });
    }
  }

  if (labeledGroupPaces) {
    if (Object.keys(labeledGroupPaces).length !== 3) throw new Error("Completá CCS, CCM y CCR en los ritmos del grupo.");
    const { ccs, ccm, ccr } = labeledGroupPaces;
    groupPaces = mergeImportedGroupPaces(groupPaces, { ccs, ccm, ccr });
  }
  if (!result.length) throw new Error("No encontré días y entrenamientos en el texto.");
  return { days: result.sort((a, b) => a.day_index - b.day_index), assignments, groupPaces };
}

function previewPlanImport(form) {
  const status = form.querySelector("[data-import-status]");
  const assignments = form.querySelector("[data-import-assignments]");
  const source = form.querySelector("[data-plan-import-text]").value;
  const people = [...form.querySelectorAll("[data-plan-member]")];
  const linked = new Map();
  let parsed;
  try {
    parsed = importPlanText(source, planAdminStart, planAdminGroup, Number(form.elements.duration.value));
    for (const { alias, paces } of parsed.assignments) {
      const id = matchImportedPlanMember(alias, people);
      if (!id) continue;
      if (linked.has(id) && JSON.stringify(linked.get(id)) !== JSON.stringify(paces)) {
        throw new Error(`Hay dos filas con ritmos distintos para ${alias}. Revisá el texto del plan.`);
      }
      linked.set(id, paces);
    }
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

  if (parsed.groupPaces) {
    for (const [key, value] of Object.entries(parsed.groupPaces)) form.elements[key].value = value;
    form.querySelectorAll("[data-individual-pace]").forEach(input => { input.value = ""; });
  }
  for (const person of people) {
    const paces = linked.get(person.dataset.planMember);
    if (!paces) continue;
    for (const input of person.querySelectorAll("[data-individual-pace]")) {
      input.value = paces[input.dataset.individualPace];
    }
  }
  form.dataset.reviewedPlanText = source;
  assignments.replaceChildren();
  const individualAliases = new Set(parsed.assignments.map(({ alias }) => normalizePlanLabel(alias)));
  const review = [
    ...parsed.assignments.filter(({ alias }) => !matchImportedPlanMember(alias, people)),
    ...parsed.roster.filter(alias => !individualAliases.has(normalizePlanLabel(alias))).map(alias => ({ alias }))
  ];
  if (!review.length) people.forEach(person => review.push({
    alias: person.dataset.alias || person.dataset.name,
    memberId: person.dataset.planMember
  }));
  let pendingPaces = 0;
  review.forEach(({ alias, paces, memberId }) => {
    const label = document.createElement("label");
    label.className = "plan-import-alias";
    label.textContent = paces ? `${alias} · ${paces.ccs} / ${paces.ccm} / ${paces.ccr}` : alias;
    const select = document.createElement("select");
    if (paces) select.dataset.importPaces = JSON.stringify(paces);
    select.add(new Option("Elegir atleta", ""));
    people.forEach(person => select.add(new Option(person.dataset.name, person.dataset.planMember)));
    select.add(new Option("Omitir en este plan", "__ignore"));
    select.value = memberId ?? (matchImportedPlanMember(alias, people) || (paces ? "" : "__ignore"));
    if (paces && !select.value) pendingPaces++;
    label.appendChild(select);
    assignments.appendChild(label);
  });
  const needsDistance = parsed.days.filter(day => !day.is_rest && day.planned_km == null).length;
  status.textContent = `${parsed.days.length} días preparados.` +
    (parsed.groupPaces ? " Se cargaron los ritmos comunes del grupo." : "") +
    (needsDistance ? ` Revisá ${needsDistance === 1 ? "el día sin distancia calculada" : "los " + needsDistance + " días sin distancia calculada"}.` : "") +
    (linked.size ? ` Ritmos individuales cargados automáticamente para ${linked.size} atletas.` : "") +
    (pendingPaces ? ` Hay ${pendingPaces} filas de ritmos individuales por vincular u omitir.` : "") +
    (review.length ? " Revisá los integrantes y sus asignaciones antes de publicar." : people.length ? "" : " Este grupo no tiene integrantes activos.");
}
