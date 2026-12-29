// Loops view: the two feedback loops with this month's numbers, the three classes over time,
// and how much money there is for each average wage. Wright draws no loops; this is my reading.
import { ink, count } from "../../../js/draw.js";
import { state } from "./state.js";

const el = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; };
const arrow = (x, y, turn, color) => `<path d="M0 0L-9 -5L-9 5Z" transform="translate(${x} ${y}) rotate(${turn})" fill="${color}"/>`;

function diagram(W, v, c) {
  const narrow = W < 520, H = 204, bw = Math.min(170, W * 0.29), mw = Math.min(150, W * 0.3), y = 76, bh = 50, mid = W / 2, red = v.looped ? c.orange : c.none, dash = v.looped ? "" : 'stroke-dasharray="5 5"';
  const box = (x, top, w, high, name, value, extra = "") => `<rect x="${x}" y="${top}" width="${w}" height="${high}" fill="${c.paper}" stroke="${c.ink}" stroke-width="1.5" ${extra}/><text class="big" x="${x + w / 2}" y="${top + high * 0.47}" text-anchor="middle" font-size="${narrow ? 15 : 19}">${value}</text><text x="${x + w / 2}" y="${top + high * 0.82}" text-anchor="middle" font-size="${narrow ? 8.5 : 10}" letter-spacing=".05em">${name}</text>`;
  const left = 2 + bw / 2, right = W - 2 - bw / 2, sh = 38, ty = 18, by = H - sh - 18, edge = mw / 2;
  return `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Two feedback loops. Reinforcing: money lets capitalists hire, workers bring in revenue, and revenue is money${v.looped ? "" : " (hiring no longer favours wealth)"}. Balancing: workers must be paid, wages use up money, and without money workers are fired.">
    <path d="M${right} ${y}V${ty + sh / 2}H${mid + edge + 9}" fill="none" stroke="${c.orange}" stroke-width="3"/>${arrow(mid + edge, ty + sh / 2, 180, c.orange)}<path d="M${mid - edge} ${ty + sh / 2}H${left}V${y - 9}" fill="none" stroke="${c.orange}" stroke-width="3"/>${arrow(left, y, 90, c.orange)}
    <path d="M${right} ${y + bh}V${by + sh / 2}H${mid + edge + 9}" fill="none" stroke="${c.ink}" stroke-width="1.5"/>${arrow(mid + edge, by + sh / 2, 180, c.ink)}<path d="M${mid - edge} ${by + sh / 2}H${left}V${y + bh + 9}" fill="none" stroke="${c.ink}" stroke-width="1.5"/>${arrow(left, y + bh, -90, c.ink)}
    <path d="M${2 + bw} ${y + bh / 2}H${mid - edge - 9}" stroke="${red}" stroke-width="3" ${dash}/>${arrow(mid - edge, y + bh / 2, 0, red)}<path d="M${mid + edge} ${y + bh / 2}H${W - 2 - bw - 9}" stroke="${c.ink}" stroke-width="3"/>${arrow(W - 2 - bw, y + bh / 2, 0, c.ink)}
    ${box(2, y, bw, bh, narrow ? "OWNERS' COINS" : "CAPITALISTS' MONEY", count(v.held))}${box(mid - edge, y, mw, bh, "HIRED / FIRED", `${count(v.hired)} / ${count(v.fired)}`, 'stroke-dasharray="4 3"')}${box(W - 2 - bw, y, bw, bh, "WORKERS", count(v.workers))}
    ${box(mid - edge, ty, mw, sh, "REVENUE", `+${count(v.revenue)}`)}${box(mid - edge, by, mw, sh, "WAGES PAID", v.wages ? `−${count(v.wages)}` : "0")}
    <text x="2" y="11" font-size="${narrow ? 9.5 : 11}"><tspan font-weight="700" fill="#b53c12">R</tspan> ${narrow ? "REINFORCING" : "REINFORCING: MONEY HIRES WORKERS, AND WORKERS BRING IN MONEY"}</text>
    <text x="2" y="${H - 3}" font-size="${narrow ? 9.5 : 11}"><tspan font-weight="700">B</tspan> ${narrow ? "BALANCING" : "BALANCING: WORKERS MUST BE PAID, AND FIRMS THAT RUN SHORT FIRE THEM"}</text></svg>`;
}

function chart(W, H, run, step, actions, c, large) {
  const l = large ? 46 : 6, r = large ? 88 : 10, t = large ? 14 : 8, b = large ? 26 : 16, T = Math.max(run.total, 1), x = (s) => l + (s / T) * (W - l - r), y = (v) => H - b - v * (H - t - b);
  const lines = [["workers", "WORKERS", c.ink, 2.2], ["unemployed", "UNEMPLOYED", c.none, 2.2], ["capitalists", "CAPITALISTS", c.orange, 3]], path = (k, to) => { let d = ""; const jump = Math.max(1, Math.floor(to / 400)); for (let s = 0; s <= to; s += jump) d += `${s ? "L" : "M"}${x(s).toFixed(1)} ${y(run.series[k][s] / run.n).toFixed(1)}`; return d; };
  const ends = lines.map(([k, name, colour]) => ({ name, colour, at: y(run.series[k][step] / run.n) })).sort((p, q) => p.at - q.at); for (let k = 1; k < 3; k++) if (ends[k].at - ends[k - 1].at < 13) ends[k].at = ends[k - 1].at + 13;
  const marks = large ? [...new Set(actions.map((a) => a.step))].filter((s) => s <= T).map((s) => `<path d="M${x(s)} ${t}V${H - b}" stroke="${c.soft}" stroke-dasharray="2 4"/><text x="${x(s) + 4}" y="${t + 9}" font-size="9.5">YOU, MONTH ${s}</text>`).join("") : "";
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="The classes over time. Month ${step}: ${lines.map(([k]) => `${count(run.series[k][step])} ${k}`).join(", ")}.">
    <path d="M${l} ${t}V${H - b}H${W - r}" fill="none" stroke="${c.ink}" stroke-width="1.5"/>${large ? [0, 0.5, 1].map((v) => `<text x="${l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10.5">${100 * v}%</text>${v ? `<path d="M${l} ${y(v)}H${W - r}" stroke="${c.deep}"/>` : ""}`).join("") : ""}${marks}
    ${run.seen ? lines.map(([k, , colour]) => `<path d="${path(k, run.last)}" fill="none" stroke="${colour}" stroke-width="1" stroke-dasharray="3 4" opacity=".55"/>`).join("") : ""}${lines.map(([k, , colour, thick]) => `<path d="${path(k, step)}" fill="none" stroke="${colour}" stroke-width="${thick}"/><circle cx="${x(step)}" cy="${y(run.series[k][step] / run.n)}" r="3.4" fill="${colour}"/>`).join("")}
    ${large ? ends.map((e) => `<text x="${W - r + 8}" y="${e.at + 4}" font-size="10">${e.name}</text>`).join("") : ""}
    <text x="${l}" y="${H - b + (large ? 16 : 12)}" font-size="${large ? 10.5 : 9.5}">${large ? (W < 520 ? "0" : "MONTH 0") : "SHARE OF ACTORS IN EACH CLASS"}</text><text x="${W - r}" y="${H - b + (large ? 16 : 12)}" text-anchor="end" font-size="${large ? 10.5 : 9.5}">${T}</text>${large ? `<text x="${(l + W - r) / 2}" y="${H - b + 16}" text-anchor="middle" font-size="10.5">${W < 520 ? "CLASSES BY MONTH" : "SHARE OF ACTORS IN EACH CLASS"}</text>` : ""}</svg>`;
}

function strip(W, ratio, c, large) {
  const H = large ? 56 : 32, top = Math.max(12, Math.ceil(ratio * 1.05)), x = (z) => 4 + (z / top) * (W - 8), y = large ? 22 : 9, h = large ? 14 : 11;
  const say = ratio <= 1 ? "AT OR BELOW 1: NOBODY CAN AFFORD A FIRST WORKER" : ratio > 6 ? "ABOVE ABOUT 6: A FEW OWNERS PULL AWAY FROM EVERYONE" : "MONEY PER ACTOR ÷ AVERAGE WAGE";
  return `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Money per actor divided by the average wage: ${ratio.toFixed(1)}. ${say.toLowerCase()}.">${large ? `<text x="4" y="12" font-size="10.5">${W < 420 ? "MONEY ÷ AVERAGE WAGE" : say}: ${ratio.toFixed(1)}</text>` : ""}<rect x="4" y="${y}" width="${W - 8}" height="${h}" fill="${c.deep}"/><rect x="${x(1)}" y="${y}" width="${x(6) - x(1)}" height="${h}" fill="${c.pale}" stroke="${c.ink}"/>
    <path d="M${x(Math.min(ratio, top))} ${y - 4}V${y + h + 4}" stroke="${c.ink}" stroke-width="3"/>${[0, 1, 6, top].map((v) => `<text x="${Math.max(4, Math.min(W - 4, x(v)))}" y="${H - 2}" text-anchor="${v === 0 ? "start" : v === top ? "end" : "middle"}" font-size="${large ? 10.5 : 9.5}">${v}</text>`).join("")}</svg>`;
}

export function createLoops(body, { onSwitch }) {
  const host = body.appendChild(el(`<div class="loops"><div class="diagram"></div><div class="switchrow"><button class="pill" role="switch" aria-checked="true"><i></i><span>Hiring favours wealth</span></button><span class="why"></span></div><div class="chart"></div><div class="strip"></div></div>`));
  const q = (s) => host.querySelector(s), pill = q(".pill");
  pill.onclick = (e) => { e.stopPropagation(); onSwitch(pill.getAttribute("aria-checked") !== "true"); };
  return {
    draw({ run, step, actions, looped, params }, large) {
      if (!run) return;
      const c = ink(), W = Math.max(host.clientWidth, 120), now = state(run, step), s = run.series;
      q(".diagram").hidden = q(".switchrow").hidden = !large; q(".switchrow").style.display = large ? "" : "none";
      if (large) {
        q(".diagram").innerHTML = diagram(W, { held: now.money.reduce((a, m, k) => a + (now.kind[k] === 3 ? m : 0), 0), hired: s.hired[step], fired: s.fired[step], workers: s.workers[step], revenue: s.revenue[step], wages: s.wages[step], looped }, c);
        pill.setAttribute("aria-checked", String(looped));
        q(".why").textContent = W > 520 ? "Off: all possible employers are equally likely. Wages have no switch." : "Off: all are equally likely.";
      }
      q(".strip").innerHTML = strip(W, params.money / ((params.wage_low + params.wage_high) / 2 || 1), c, large);
      q(".chart").innerHTML = chart(W, Math.max(60, q(".chart").clientHeight), run, step, actions, c, large);
    },
    pick: () => null,
  };
}
