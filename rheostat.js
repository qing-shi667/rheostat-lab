"use strict";

const LAMP_OHMS = 12;
const state = { position: 50, connection: "ac", voltage: 6, maxOhms: 20, closed: true, records: [] };
const $ = id => document.getElementById(id);

function calculate({ position, connection, voltage, maxOhms, closed }) {
  const fraction = position / 100;
  const resistorOhms = connection === "ac" ? maxOhms * fraction : connection === "bc" ? maxOhms * (1 - fraction) : maxOhms;
  const totalOhms = LAMP_OHMS + resistorOhms;
  const currentA = closed ? voltage / totalOhms : 0;
  return { resistorOhms, totalOhms, currentA, lampVoltageV: currentA * LAMP_OHMS, lampPowerW: currentA * currentA * LAMP_OHMS };
}

const fixed = (n, digits = 1) => n.toFixed(digits);
function current() { return calculate(state); }
function connectionLabel(key) { return ({ ac: "A + C", bc: "B + C", ab: "A + B" })[key]; }

function render() {
  const result = current();
  $("position").value = state.position;
  $("position-output").textContent = `${state.position}%`;
  $("voltage-output").textContent = `${fixed(state.voltage)} V`;
  $("max-output").textContent = `${state.maxOhms} Ω`;
  $("battery-label").textContent = `${fixed(state.voltage)} V`;
  $("resistor-value").textContent = `${fixed(result.resistorOhms)} Ω`;
  $("r-value").textContent = fixed(result.resistorOhms);
  $("i-value").textContent = fixed(result.currentA, 3);
  $("lamp-voltage").textContent = fixed(result.lampVoltageV, 2);
  $("power-value").textContent = fixed(result.lampPowerW, 2);
  $("total-value").textContent = `${fixed(result.totalOhms)} Ω`;
  $("r-hint").textContent = state.connection === "ab" ? "整段电阻丝接入" : `接 ${connectionLabel(state.connection)} 两端`;
  $("circuit-status").textContent = state.closed ? "● 电路接通" : "○ 开关断开";
  $("switch").classList.toggle("on", state.closed);
  $("switch").setAttribute("aria-pressed", String(state.closed));
  $("switch").setAttribute("aria-label", state.closed ? "断开开关" : "闭合开关");
  $("stage").classList.toggle("off", !state.closed);
  const brightness = state.closed ? Math.min(1, result.lampPowerW / 3) : 0;
  $("lamp").style.setProperty("--brightness", brightness.toFixed(3));
  $("lamp").setAttribute("aria-label", `灯泡亮度约 ${Math.round(brightness * 100)}%`);
  $("slider-visual").style.left = `${8 + state.position * .84}%`;
  const active = $("active-track");
  active.style.left = state.connection === "bc" ? `${state.position}%` : "0%";
  active.style.width = state.connection === "ab" ? "100%" : state.connection === "bc" ? `${100 - state.position}%` : `${state.position}%`;
  for (const input of document.querySelectorAll('input[type="range"]')) {
    const percent = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min)) * 100;
    input.style.setProperty("--progress", `${percent}%`);
  }
  renderCurve();
}

function addSvg(tag, attrs, parent, content) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  if (content !== undefined) node.textContent = content;
  parent.append(node);
  return node;
}
function renderCurve() {
  const grid = $("curve-grid");
  grid.replaceChildren();
  const left = 37, top = 14, width = 305, height = 144;
  const maxCurrent = state.voltage / LAMP_OHMS;
  const yFor = value => top + height * (1 - value / maxCurrent);
  for (let i = 0; i <= 3; i++) {
    const y = top + i * height / 3;
    addSvg("line", { x1: left, y1: y, x2: left + width, y2: y, class: "axis" }, grid);
    addSvg("text", { x: left - 7, y: y + 3, "text-anchor": "end", class: "axis-label" }, grid, fixed(maxCurrent * (1 - i / 3), 2));
  }
  for (const x of [0, 50, 100]) addSvg("text", { x: left + width * x / 100, y: 177, "text-anchor": "middle", class: "axis-label" }, grid, `${x}%`);
  const points = [];
  for (let p = 0; p <= 100; p += 2) {
    const amp = calculate({ ...state, position: p, closed: true }).currentA;
    points.push(`${p ? "L" : "M"}${fixed(left + width * p / 100, 2)},${fixed(yFor(amp), 2)}`);
  }
  $("curve-path").setAttribute("d", points.join(" "));
  const marker = $("curve-point");
  marker.setAttribute("cx", left + width * state.position / 100);
  marker.setAttribute("cy", yFor(calculate({ ...state, closed: true }).currentA));
  marker.style.opacity = state.closed ? "1" : ".4";
}

function renderRecords() {
  const body = $("records-body");
  $("record-count").textContent = `共 ${state.records.length} 组数据`;
  $("clear-records").disabled = $("export-records").disabled = !state.records.length;
  body.replaceChildren();
  if (!state.records.length) {
    const row = body.insertRow(); row.className = "empty";
    const cell = row.insertCell(); cell.colSpan = 7; cell.textContent = "暂无数据，调节滑片后点击“记录本次数据”";
    return;
  }
  for (const record of state.records) {
    const row = body.insertRow();
    const cells = [record.index, connectionLabel(record.connection), `${record.position}%`, `${fixed(record.resistorOhms)} Ω`, `${fixed(record.currentA, 3)} A`, `${fixed(record.lampPowerW, 2)} W`, record.closed ? "闭合" : "断开"];
    for (const text of cells) row.insertCell().textContent = text;
  }
}

function record() {
  state.records.push({ index: state.records.length + 1, position: state.position, connection: state.connection, closed: state.closed, voltage: state.voltage, maxOhms: state.maxOhms, ...current() });
  renderRecords();
}
function csvCell(value) { const text = String(value); return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; }
function exportRecords() {
  if (!state.records.length) return;
  const rows = [["序号", "接线方式", "滑片位置 (%)", "电源电压 (V)", "最大电阻 (Ω)", "接入电阻 (Ω)", "电路电流 (A)", "灯泡电压 (V)", "灯泡功率 (W)", "开关状态"],
    ...state.records.map(r => [r.index, connectionLabel(r.connection), r.position, fixed(r.voltage), r.maxOhms, fixed(r.resistorOhms), fixed(r.currentA, 3), fixed(r.lampVoltageV, 2), fixed(r.lampPowerW, 2), r.closed ? "闭合" : "断开"])];
  const blob = new Blob(["\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = "滑动变阻器实验记录.csv"; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("position").addEventListener("input", event => { state.position = Number(event.target.value); render(); });
$("voltage").addEventListener("input", event => { state.voltage = Number(event.target.value); render(); });
$("max-resistance").addEventListener("input", event => { state.maxOhms = Number(event.target.value); render(); });
document.querySelectorAll('input[name="connection"]').forEach(input => input.addEventListener("change", event => { if (event.target.checked) { state.connection = event.target.value; render(); } }));
$("switch").addEventListener("click", () => { state.closed = !state.closed; render(); });
$("reset").addEventListener("click", () => {
  Object.assign(state, { position: 50, connection: "ac", voltage: 6, maxOhms: 20, closed: true });
  $("voltage").value = 6; $("max-resistance").value = 20;
  document.querySelector('input[name="connection"][value="ac"]').checked = true;
  render();
});
$("record").addEventListener("click", record);
$("clear-records").addEventListener("click", () => { state.records = []; renderRecords(); });
$("export-records").addEventListener("click", exportRecords);

const stage = $("stage"), slider = $("slider-visual");
let dragging = false;
function positionFromPointer(event) {
  const track = stage.querySelector(".resistor-track").getBoundingClientRect();
  state.position = Math.max(0, Math.min(100, Math.round((event.clientX - track.left) / track.width * 100)));
  render();
}
slider.addEventListener("pointerdown", event => { dragging = true; slider.setPointerCapture(event.pointerId); positionFromPointer(event); });
slider.addEventListener("pointermove", event => { if (dragging) positionFromPointer(event); });
slider.addEventListener("pointerup", () => { dragging = false; });
slider.addEventListener("pointercancel", () => { dragging = false; });

render(); renderRecords();
