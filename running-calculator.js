const runningDistanceFormat = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 });
const runningTargets = { pace: "Ritmo", time: "Tiempo", distance: "Distancia" };
const runningFields = {
  distance: '<label>Distancia (km)<input name="distance" inputmode="decimal" placeholder="10,5" required></label>',
  time: '<label>Tiempo (h:mm:ss o mm:ss)<input name="time" inputmode="text" placeholder="0:50:00" required></label>',
  pace: '<label>Ritmo (min:ss por km)<input name="pace" inputmode="text" placeholder="5:00" required></label>'
};

function runningCalculatorScreen() {
  return `<h1>Calculadora running</h1>
    <article><form id="runningCalculator">
      <label>Quiero calcular<select name="target">
        ${Object.entries(runningTargets).map(([key, label]) => `<option value="${key}">${label}</option>`).join("")}
      </select></label>
      <div id="runningInputs"></div>
      <button type="submit" class="primary">Calcular</button>
      <p role="status" id="runningResult" hidden></p>
    </form></article>`;
}

function runningSeconds(value, allowHours) {
  const match = value.trim().match(allowHours ? /^(?:(\d{1,3}):([0-5]?\d)|(\d{1,3})):([0-5]\d)$/ : /^(\d{1,3}):([0-5]\d)$/);
  if (!match) return NaN;
  if (!allowHours) return Number(match[1]) * 60 + Number(match[2]);
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? match[3]) * 60 + Number(match[4]);
}

function runningClock(seconds, showHours) {
  const total = Math.round(seconds);
  const pad = value => String(value).padStart(2, "0");
  const minutes = Math.floor(total / 60);
  const prefix = showHours ? `${Math.floor(minutes / 60)}:${pad(minutes % 60)}` : String(minutes);
  return `${prefix}:${pad(total % 60)}`;
}

function calculateRunning(target, values) {
  const distanceText = String(values.distance ?? "").trim();
  const distance = /^\d{1,5}(?:[,.]\d{1,3})?$/.test(distanceText) ? Number(distanceText.replace(",", ".")) : NaN;
  const time = runningSeconds(String(values.time ?? ""), true);
  const pace = runningSeconds(String(values.pace ?? ""), false);
  if (target !== "distance" && !(distance > 0)) throw new Error("Ingresá una distancia mayor a cero en kilómetros.");
  if (target !== "time" && !(time > 0)) throw new Error("Ingresá un tiempo mayor a cero en formato h:mm:ss o mm:ss.");
  if (target !== "pace" && !(pace > 0)) throw new Error("Ingresá un ritmo mayor a cero en formato min:ss.");
  if (target === "pace") return time / distance < 0.5 ? "Menos de 1 s/km" : `${runningClock(time / distance, false)} min/km`;
  if (target === "time") return distance * pace < 0.5 ? "Menos de 1 segundo" : runningClock(distance * pace, true);
  return time / pace < 0.0005 ? "Menos de 1 m" : `${runningDistanceFormat.format(time / pace)} km`;
}

function bindRunningCalculator(form) {
  const inputs = form.querySelector("#runningInputs");
  const result = form.querySelector("#runningResult");
  const target = form.elements.target;
  const saved = {};
  const sync = () => {
    for (const input of inputs.querySelectorAll("input")) saved[input.name] = input.value;
    inputs.innerHTML = Object.entries(runningFields).filter(([key]) => key !== target.value)
      .map(([, field]) => `<p>${field}</p>`).join("");
    for (const input of inputs.querySelectorAll("input")) input.value = saved[input.name] ?? "";
    result.hidden = true;
  };
  sync();
  target.addEventListener("change", sync);
  form.addEventListener("input", () => { result.hidden = true; });
  form.addEventListener("submit", event => {
    event.preventDefault();
    try {
      result.textContent = calculateRunning(target.value, Object.fromEntries(new FormData(form)));
      result.className = "metric";
    } catch (error) {
      result.textContent = error.message;
      result.className = "muted";
    }
    result.hidden = false;
  });
}
