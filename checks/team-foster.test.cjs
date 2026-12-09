const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const html = read("index.html");
const functionSource = (name, next) => html.slice(html.indexOf(name), html.indexOf(next));

test("los scripts principales y sus archivos se pueden cargar", () => {
  for (const [, source] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(source);
  for (const [, name] of html.matchAll(/<script src="([a-z-]+\.js)(?:\?[^"]+)?"/g)) new vm.Script(read(name));
  for (const name of ["mediano.png", "grande-series.png", "grande-opciones.png", "team-foster-scriptable.txt"]) {
    assert.ok(fs.statSync(path.join(root, "widgets", name)).size > 0);
  }
});

test("el encabezado muestra los accesos que corresponden a cada cuenta", () => {
  const context = vm.createContext({
    originalHeader: { innerHTML: "" },
    logo: "",
    adminMode: false,
    developerMode: false,
    safe: String,
    groupName: () => "Grupo 2",
    profileIcon: name => name,
    profileInitials: () => "AT",
    $: () => ({ addEventListener() {} }),
    toggleDevicePush() {},
    updateDevicePushButton() {},
    showHeaderAvatar() {}
  });
  vm.runInContext(functionSource("const isAdmin =", "function profileInitials") +
    functionSource("function renderHeader()", "function switchAdminMode"), context);
  for (const [profile, administrator, developer] of [
    [{ active: true, role: "athlete", full_name: "Atleta" }, false, false],
    [{ active: true, role: "admin", full_name: "Administrador" }, true, false],
    [{ active: true, role: "admin", full_name: "Desarrollador", developerAccess: true }, true, true]
  ]) {
    context.currentProfile = profile;
    vm.runInContext("renderHeader()", context);
    const header = context.originalHeader.innerHTML;
    assert.equal(header.includes('aria-label="Administrador"'), administrator);
    assert.equal(header.includes('aria-label="Configuración de la app"'), developer);
    assert.match(header, /id="headerPush"/);
    assert.match(header, /onclick="refreshApp\(\)"/);
  }
});

test("Actualizar refresca cada modo sin recargar y conserva el estado de la pantalla", async () => {
  const currentProfile = { id: "account", role: "admin", full_name: "Antes" };
  const button = { disabled: false, setAttribute() {}, removeAttribute() {} };
  const status = { textContent: "" };
  const option = { id: "profileDues", open: false };
  const elements = { headerRefresh: button, refreshStatus: status, profileDues: option, screenLock: { open: false } };
  const renders = [];
  let logRefreshes = 0;
  let previewRefreshes = 0;
  const context = vm.createContext({
    $: id => elements[id], currentProfile, adminMode: false, developerMode: false, page: 4, renderVersion: 1,
    document: { querySelectorAll: () => context.page === 4 ? [{ id: "profileDues" }] : [] },
    TF: { profile: async () => ({ ...currentProfile, full_name: "Después" }) },
    profileAvatarRequests: new WeakMap(),
    planWeekData: {}, planWeekOffset: 2, progressPeriod: "month",
    isDeveloper: () => true, applyTheme() {}, renderHeader() {},
    render: async () => { renders.push(context.page); context.renderVersion++; return true; },
    refreshActivity: () => { logRefreshes++; },
    refreshAthletePreview: () => { previewRefreshes++; },
    loadProfile() { assert.fail("No debe reiniciar la sesión"); },
    location: { replace() { assert.fail("No debe recargar la aplicación"); } }
  });
  vm.runInContext(functionSource("async function refreshCurrentScreen()", "const checkFosterVersion"), context);
  for (const page of [0, 1, 2, 3, 4, 10, 5, 6, 7, 8, 9]) {
    context.page = page;
    context.adminMode = page >= 5 && page <= 8;
    context.developerMode = page === 9;
    await vm.runInContext("refreshApp()", context);
    assert.equal(button.disabled, false);
  }
  assert.equal(currentProfile.full_name, "Después");
  assert.deepEqual(renders, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(option.open, true);
  assert.equal(context.planWeekData, null);
  assert.equal(context.planWeekOffset, 2);
  assert.equal(context.progressPeriod, "month");
  assert.equal(logRefreshes, 1);
  assert.equal(previewRefreshes, 1);
});

test("el aviso de actualización espera a que la pantalla esté desbloqueada y libre", () => {
  let blocked = false;
  const context = vm.createContext({
    currentProfile: {},
    $: () => ({ querySelector: () => null }),
    document: { querySelector: () => blocked }
  });
  vm.runInContext(functionSource("function canPromptFosterRefresh()", "function promptFosterRefresh("), context);
  assert.equal(context.canPromptFosterRefresh(), true);
  blocked = true;
  assert.equal(context.canPromptFosterRefresh(), false);
  blocked = false;
  context.currentProfile.mustChangePassword = true;
  assert.equal(context.canPromptFosterRefresh(), false);
});

test("Atletas incluye a administradores y Perfil conserva las opciones nuevas", () => {
  assert.match(html, /TF\.athletes\(\{ includeAdmins: true \}\)/);
  assert.match(read("athletes.js"), /Administrador y atleta/);
  assert.match(html, /Personalización/);
  assert.match(html, /id="widgetGuide"/);
  assert.match(html, /Mis Ritmos de referencia/);
});

test("el plan muestra los ritmos asignados junto a la guía en los grupos del 3 al 6", () => {
  const context = vm.createContext({ profileIcon: () => "", paceGrid: paces => paces.ccs ?? "Sin asignar" });
  vm.runInContext(functionSource("function planPacesCard(", "const openProfileDues"), context);
  for (const group of [3, 4, 5, 6]) {
    const card = context.planPacesCard({ ccs: "6:00" }, group);
    for (const line of [
      "CCS ritmo fondo suave", "CCM ritmo -20 CCS", "CCR ritmo -10 CCM", "CCRR ritmo -5 CCR",
      "CCS 5:10", "CCM 4:50", "CCR 4:40", "CCRR 4:35"
    ]) assert.ok(card.includes(line));
    assert.match(card, /id="profilePaces"[^>]*>6:00/);
  }
  for (const group of [0, 1, 2, null]) {
    const card = context.planPacesCard({ ccs: "6:00" }, group);
    assert.match(card, /id="profilePaces"[^>]*>6:00/);
    assert.doesNotMatch(card, /plan-pace-guide/);
  }
});

test("Cuotas se controla mediante el interruptor de Desarrollador", () => {
  const context = vm.createContext({ duesModuleEnabled: false });
  vm.runInContext(functionSource("function duesAreOpen", "function duesLaunchNotice"), context);
  assert.equal(context.duesAreOpen(), false);
  context.duesModuleEnabled = true;
  assert.equal(context.duesAreOpen(), true);
});

test("una fila sin nombres carga los ritmos comunes y las filas con alias siguen siendo individuales", () => {
  const context = vm.createContext({});
  vm.runInContext(read("plan-import.js"), context);
  const result = vm.runInContext(`parsePlanDays([
    "Lunes", "8 km CCS", "Ritmos aeróbicos", "CCS/CCM/CCR",
    "4:50 / 4:30 / 4:20", "Mati/Pato 4:30 / 4:10 / 4:00"
  ], 7)`, context);
  assert.equal(result.groupPaces.ccs, "4:50");
  assert.equal(result.assignments.length, 2);
  assert.equal(result.assignments[1].alias, "Pato");
  assert.equal(result.assignments[1].paces.ccs, "4:30");
});

test("Editar atleta conserva el último valor publicado de cada ritmo", () => {
  const context = vm.createContext({
    athlete: { id: "lucas", group_number: 2, paces: [{ ccr: "4:15" }] },
    plans: [
      { group_number: 2, starts_on: "2026-11-30", published_at: "2026-11-30", published_paces: { ccm: "4:30" } },
      { group_number: 2, starts_on: "2026-11-23", published_at: "2026-11-23",
        published_paces: { ccs: "5:00" }, published_athlete_paces: { lucas: { ccs: "4:55" } } },
      { group_number: 2, starts_on: "2026-12-07", published_at: "2026-12-01", published_paces: { ccs: "4:00" } }
    ]
  });
  vm.runInContext(read("athletes.js"), context);
  const result = vm.runInContext('athleteReferencePaces(athlete, plans, "2026-12-02")', context);
  assert.equal(result.ccs, "4:55");
  assert.equal(result.ccm, "4:30");
  assert.equal(result.ccr, "4:15");
});

test("el importador asigna el título según los ritmos, el día y las opciones", () => {
  const context = vm.createContext({});
  vm.runInContext(read("plan-import.js"), context);
  const titles = vm.runInContext(`parsePlanDays([
    "Lunes", "Semana 1", "4 kms CCS + 6 kms CCM + 2 kms CCR",
    "Martes", "Semana 1", "8 kms CCS",
    "Miércoles", "Semana 1", "10 x 200 progresivos",
    "Jueves", "Semana 1", "8 kms CCS",
    "Sábado", "Semana 1", "12 kms CCS o 5000 pista AAP",
    "Sábado", "Semana 2", "8 kms CCS + 2 kms CCM + 2 kms CCR",
    "Domingo", "Semana 1", "Descanso"
  ], 14).days.map(day => day.title).join("|")`, context);
  assert.equal(titles, "Variaciones continuas de ritmo|Entrenamiento suave|Series|Entrenamiento suave|Entrenamiento o Carrera|Descanso|Fondo con variaciones de ritmo");
  assert.equal(vm.runInContext('parsePlanDays(["Sábado", "12 kms CCS"], 7).days[0].title', context), "Fondo");
});

test("los títulos genéricos de planes publicados respetan las reglas sin cambiar títulos personalizados", () => {
  const context = vm.createContext({});
  vm.runInContext(read("progress.js") + "\n" + read("plan-import.js"), context);
  for (const [date, description, title, expected] of [
    ["2026-11-30", "4 km CCS + 6 km CCM + 2 km CCR", "Carrera continua", "Variaciones continuas de ritmo"],
    ["2026-12-01", "8 km CCS", "Carrera continua", "Entrenamiento suave"],
    ["2026-12-03", "8 km CCS", "Entrenamiento", "Entrenamiento suave"],
    ["2026-12-05", "12 km CCS", "Carrera continua", "Fondo"],
    ["2026-12-05", "8 km CCS + 2 km CCM + 2 km CCR", "Carrera continua", "Fondo con variaciones de ritmo"],
    ["2026-12-05", "12 km CCS o 5000 pista AAP", "Carrera continua", "Entrenamiento o Carrera"],
    ["2026-12-05", "12 km CCS\n05/12 Nota: revisar opciones para la próxima semana", "Carrera continua", "Fondo"],
    ["2026-12-05", "12 km CCS", "Fondo del equipo", "Fondo del equipo"]
  ]) {
    assert.equal(context.workoutDisplayTitle({ workout_date: date, description, title }), expected);
  }
});

test("el importador conserva la nómina del grupo aunque los ritmos sean comunes", () => {
  const context = vm.createContext({ workoutDateKey: date => date.toISOString().slice(0, 10) });
  vm.runInContext(read("plan-import.js"), context);
  const result = vm.runInContext(`importPlanText([
    "Semana del 30/11 al 6/12", "GRUPO 2 (3)", "Pato/Mati/Álvaro", "Activos 3",
    "Lunes", "8 kms CCS", "Ritmos aeróbicos", "CCS/CCM/CCR", "4:50 / 4:30 / 4:20"
  ].join("\\n"), "2026-11-30", 2, 7)`, context);
  assert.equal(result.roster.join("|"), "Pato|Mati|Álvaro");
  assert.equal(result.groupPaces.ccs, "4:50");
  assert.equal(result.assignments.length, 0);
});

test("el descanso de domingo queda separado de los ritmos comunes del Grupo 4", () => {
  const context = vm.createContext({});
  vm.runInContext(read("plan-import.js"), context);
  const inline = vm.runInContext(`parsePlanDays([
    "Domingo Semana 1 **Descanso.** Ritmos del grupo",
    "CCM / CCS / CCR", "5:10 / 5:35 / 4:55"
  ], 7)`, context);
  assert.equal(inline.days[0].is_rest, true);
  assert.equal(inline.days[0].title, "Descanso");
  assert.equal(inline.days[0].description, null);
  assert.equal(inline.groupPaces.ccs, "5:35");
  assert.equal(inline.groupPaces.ccm, "5:10");
  assert.equal(inline.groupPaces.ccr, "4:55");

  const labeled = vm.runInContext(`parsePlanDays([
    "Domingo", "Semana 1", "Día de descanso", "Ritmos aeróbicos",
    "CCS: 5:35 / CCM: 5:10 / CCR: 4:55"
  ], 7)`, context);
  assert.equal(labeled.days[0].is_rest, true);
  assert.equal(labeled.groupPaces.ccm, "5:10");
});

test("los formatos reales de Pato separan el descanso de los ritmos comunes o individuales", () => {
  const context = vm.createContext({ workoutDateKey: date => date.toISOString().slice(0, 10) });
  vm.runInContext(read("plan-import.js"), context);
  const group3 = vm.runInContext(`importPlanText([
    "Semana del 30/11 al 6/12", "GRUPO 3 (12)",
    "Vale/Juli/Dalma/Mauro/Gonza D/Lucas/Gonza C/Berni/Facu/Juani/Mati B/Valen", "PLAN GENERAL. SEMANA 49",
    "Lunes", "Semana 1", "4 kms CCS + 4 kms CCM + 2 kms CCR",
    "Martes", "Semana 1", "8 kms CCS",
    "Miércoles", "Semana 1", "4 kms EC", "10 x 150 progresivos x 150 regenerativos", "2 kms reg",
    "Jueves", "Semana 1", "Descanso", "Viernes", "Semana 1", "6 kms reg",
    "Sábado", "Semana 1", "12 kms CCS o 5000 pista AAP", "Domingo", "Semana 1", "Descanso",
    "Ritmos", "CCS ritmo fondo suave", "CCM ritmo -20 CCS", "CCR ritmo -10 CCM", "CCRR ritmo -5 CCR",
    "Ejemplo", "CCS 5:10", "CCM 4:50", "CCR 4:40", "CCRR 4:35"
  ].join("\\n"), "2026-11-30", 3, 7)`, context);
  assert.equal(group3.days.length, 7);
  assert.equal(group3.days[6].title, "Descanso");
  assert.equal(group3.days[6].description, null);
  assert.equal(group3.groupPaces.ccs, "5:10");
  assert.equal(group3.groupPaces.ccm, "4:50");
  assert.equal(group3.groupPaces.ccr, "4:40");
  assert.equal(group3.assignments.length, 0);

  const group2 = vm.runInContext(`importPlanText([
    "Semana del 30/11 al 6/12", "GRUPO 2 (11)",
    "Pato/Mati/Bebe/Sonia/Jose/Giuli/Carlos/Ima/Alvaro/Fer/Guille", "PLAN GENERAL. SEMANA 49", "Activos 11",
    "Lunes", "Semana 1", "4 kms CCS + 6 kms CCM + 2 kms CCR",
    "Martes", "Semana 1", "8 kms CCS",
    "Miércoles", "Semana 1", "4 kms EC", "10 x 200 progresivos x 200 regenerativos", "2 kms reg",
    "Jueves", "Semana 1", "Descanso", "Viernes", "Semana 1", "6 kms reg",
    "Sábado", "Semana 1", "12 kms CCS  o 5000 pista AAP", "Domingo", "Semana 1", "Descanso",
    "Ritmos Aeróbicos", "CCS/CCM/CCR", "Fede/Mati 4:30 / 4:10 / 4:00",
    "Guille/Jose/Ima 4:40 / 4:20 / 4:10", "Bebe 4:45 / 4:25 / 4:15",
    "Álvaro/Carlos/Giuli/Pato 4:50 / 4:30 / 4:20", "Sonia D 4:55 / 4:35 / 4:25"
  ].join("\\n"), "2026-11-30", 2, 7)`, context);
  assert.equal(group2.days[6].title, "Descanso");
  assert.equal(group2.days[2].planned_km, 10);
  assert.equal(group2.groupPaces, undefined);
  const imanol = group2.assignments.find(row => row.alias === "Ima");
  assert.equal(imanol.paces.ccs, "4:40");
  assert.equal(imanol.paces.ccm, "4:20");
  assert.equal(imanol.paces.ccr, "4:10");
});

test("los ritmos individuales solo se vinculan a una coincidencia única", () => {
  const member = (planMember, name, alias) => ({ dataset: { planMember, name, alias } });
  const context = vm.createContext({
    people: [member("a", "Carlos Báez", "Carlitos Báez"), member("b", "Ana Pérez", "")]
  });
  vm.runInContext(read("plan-import.js"), context);
  assert.equal(vm.runInContext('matchImportedPlanMember("Carlitos Baez", people)', context), "a");
  assert.equal(vm.runInContext('matchImportedPlanMember(" ANA  PEREZ ", people)', context), "b");
  assert.equal(vm.runInContext('matchImportedPlanMember("Carlitos", people)', context), "");
  context.people.push(member("c", "Carlitos Báez", ""));
  assert.equal(vm.runInContext('matchImportedPlanMember("Carlitos Baez", people)', context), "");
});

test("el bloque aeróbico al final asigna a Carlos los tres ritmos de su fila", () => {
  const context = vm.createContext({ lines: [
    "Lunes: 4 kms CCS + 6 kms CCM + 2 kms CCR",
    "Martes: 8 kms CCS",
    "Miércoles: 4 kms EC", "10 x 200 progresivos x 200 regenerativos", "2 kms reg",
    "Jueves: Descanso",
    "Viernes: 6 kms reg",
    "Sábado: 12 kms CCS o 5000 pista AAP",
    "Domingo: Descanso",
    "Ritmos Aeróbicos", "CCS/CCM/CCR",
    "Fede/Mati 4:30 / 4:10 / 4:00",
    "Guille/Jose/Ima 4:40 / 4:20 / 4:10",
    "Bebe 4:45 / 4:25 / 4:15",
    "Álvaro/Carlos/Giuli/Pato 4:50 / 4:30 / 4:20",
    "Sonia D 4:55 / 4:35 / 4:25"
  ] });
  vm.runInContext(read("progress.js") + "\n" + read("plan-import.js"), context);
  const result = vm.runInContext("parsePlanDays(lines, 7)", context);
  assert.equal(result.days.length, 7);
  const carlos = result.assignments.find(row => row.alias === "Carlos");
  assert.deepEqual({ ...carlos.paces }, { ccs: "4:50", ccm: "4:30", ccr: "4:20" });
});

test("Administración muestra los títulos inferidos en todos los grupos", () => {
  const start = "2026-11-30";
  const context = vm.createContext({
    planAdminGroup: 0,
    safe: value => String(value ?? ""),
    plan: {
      starts_on: start, draft_duration: 7, updated_at: start,
      draft_days: [
        { day_index: 1, title: "Carrera continua", description: "8 kms CCS" },
        { day_index: 5, title: "Carrera continua", description: "12 kms CCS" },
        { day_index: 6, title: "Sesión personalizada", description: "8 kms CCS" }
      ]
    }
  });
  for (const name of ["progress.js", "plan-import.js", "admin.js"]) vm.runInContext(read(name), context);
  for (let group = 0; group <= 6; group++) {
    context.selectedGroup = group;
    context.plan.group_number = group;
    const markup = vm.runInContext("planAdminStart = plan.starts_on; planAdminGroup = selectedGroup; adminPlansScreen([plan], [])", context);
    assert.match(markup, /<small>Entrenamiento suave<\/small>/);
    assert.match(markup, /<small>Fondo<\/small>/);
    assert.match(markup, /<small>Sesión personalizada<\/small>/);
  }
});


test("solo una versión más nueva pide confirmación antes de recargar", async () => {
  assert.match(html, /id="installedVersion"[^>]*>Versión \d{4}\.\d{2}\.\d{2}\.\d+/);
  for (const [latest, shouldPrompt] of [["2026.12.04.8", false], ["2026.12.04.7", false], ["2026.12.04.10", true]]) {
    let check, confirm, reloads = 0;
    const context = vm.createContext({
      window: { addEventListener() {} }, document: { hidden: false, addEventListener() {} },
      navigator: { onLine: true }, location: { href: "https://example.com/" }, URL,
      DOMParser: class { parseFromString() { return { getElementById: () => ({ textContent: "Versión " + latest }) }; } },
      setInterval: callback => { check = callback; },
      fetch: async () => ({ ok: true, text: async () => "" }),
      options: {
        installedVersion: "Versión 2026.12.04.8",
        canPrompt: () => true,
        prompt: callback => { confirm = callback; },
        reload: () => { reloads++; }
      }
    });
    vm.runInContext(read("daily-refresh.js") + "\nwindow.startVersionRefresh(options)", context);
    await check();
    assert.equal(typeof confirm === "function", shouldPrompt);
    assert.equal(reloads, 0);
    confirm?.();
    assert.equal(reloads, shouldPrompt ? 1 : 0);
  }
});

test("la firma de MatiSueta enlaza a WhatsApp solo en Ayuda", () => {
  const context = vm.createContext({});
  vm.runInContext(read("signature.js"), context);
  const help = context.fosterSignature("https://wa.me/123");
  const login = context.fosterSignature();
  assert.match(help, /<a class="ms-wordmark" href="https:\/\/wa\.me\/123"/);
  assert.match(login, /<span class="ms-wordmark">/);
  assert.match(help, /class="ms-click-cue" aria-hidden="true"/);
  assert.doesNotMatch(login, /href=|ms-click-cue/);
  assert.match(html, /class="ms-signature-login">\$\{fosterSignature\(\)\}/);
});

test("volver a la PWA comprueba la versión antes del siguiente control periódico", async () => {
  const events = {};
  let latest = "2026.12.04.11";
  let fetches = 0;
  let prompts = 0;
  const context = vm.createContext({
    window: { addEventListener() {} },
    document: { hidden: false, addEventListener: (event, callback) => { events[event] = callback; } },
    navigator: { onLine: true }, location: { href: "https://example.com/" }, URL,
    DOMParser: class { parseFromString() { return { getElementById: () => ({ textContent: "Versión " + latest }) }; } },
    setInterval: callback => { events.interval = callback; },
    fetch: async () => { fetches++; return { ok: true, text: async () => "" }; },
    options: { installedVersion: "Versión 2026.12.04.11", canPrompt: () => true, prompt: () => { prompts++; } }
  });
  const checkNow = vm.runInContext(read("daily-refresh.js") + "\nwindow.startVersionRefresh(options)", context);
  await checkNow();
  assert.equal(prompts, 0);
  latest = "2026.12.04.12";
  await events.interval();
  assert.equal(fetches, 1);
  await events.visibilitychange();
  assert.equal(fetches, 2);
  assert.equal(prompts, 1);
});

test("la inspección de avisos espera el servicio y confirma un resultado inicialmente vacío", async () => {
  let ready;
  let reads = 0;
  const subscription = { endpoint: "https://example.com/push" };
  const context = vm.createContext({
    window: { PushManager: {}, Notification: {} },
    Notification: { permission: "granted" },
    navigator: { serviceWorker: { ready: new Promise(resolve => { ready = resolve; }) } },
    setTimeout: (callback, delay) => delay === 700 ? queueMicrotask(callback) : setTimeout(callback, delay),
    clearTimeout
  });
  vm.runInContext(read("notifications.js"), context);
  const checking = vm.runInContext("inspectDeviceSubscription()", context);
  assert.equal(vm.runInContext("inspectDeviceSubscription()", context), checking);
  assert.equal(reads, 0);
  ready({ pushManager: { getSubscription: async () => ++reads === 1 ? null : subscription } });
  assert.equal(await checking, subscription);
  assert.equal(reads, 2);
});

test("el mes vigente espera la confirmación de las cuotas anteriores", () => {
  const context = vm.createContext({ safe: String, payments: [
    { period: "2027-01-01", paid: false, reported_at: "2027-03-30" },
    { period: "2027-02-01", paid: true }
  ] });
  vm.runInContext(read("dues.js") + '\ncurrentDuesMonth = () => "2027-03"', context);
  const show = () => vm.runInContext('athleteDuesScreen({payments, firstMonth: "2027-01", rate: 50000})', context);
  assert.match(show(), /<button class="primary" type="button" disabled>Informar pago/);
  assert.match(show(), /En revisión/);
  assert.match(show(), /50\.000/);
  context.payments[0].paid = true;
  assert.match(show(), /data-dues-action="report" data-month="2027-03"/);
});

test("el ojito alterna la visibilidad de la contraseña sin modificar el valor", () => {
  const input = { type: "password", value: "clave de ejemplo" };
  const button = { setAttribute(name, value) { this[name] = value; } };
  const context = vm.createContext({
    $: id => id === "loginPassword" ? input : button,
    profileIcon: String
  });
  vm.runInContext(functionSource("function togglePassword()", "async function login("), context);
  context.togglePassword();
  assert.equal(input.type, "text");
  assert.equal(button["aria-label"], "Ocultar contraseña");
  assert.equal(button.innerHTML, "eye");
  context.togglePassword();
  assert.equal(input.type, "password");
  assert.equal(button["aria-label"], "Mostrar contraseña");
  assert.equal(button.innerHTML, "eye-off");
  assert.equal(input.value, "clave de ejemplo");
});
