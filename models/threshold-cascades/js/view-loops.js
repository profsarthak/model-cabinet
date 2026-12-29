// Loops view: the two feedback loops with live numbers, people on over time, and
// where the current settings sit against the tipping points.
import { ink, count } from "../../../js/draw.js";

const el = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; };
const arrow = (x, y, turn, color) => `<path d="M0 0L-9 -5L-9 5Z" transform="translate(${x} ${y}) rotate(${turn})" fill="${color}"/>`;

function diagram(W, { off, joining, on, looped }, c) {
  const narrow = W < 520, H = 218, bw = Math.min(170, W * 0.27), jw = Math.min(140, W * 0.26), y = 74, bh = 66, mid = W / 2;
  const red = looped ? c.orange : c.none, dash = looped ? "" : 'stroke-dasharray="5 5"';
  const box = (x, w, name, value, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${bh}" fill="${c.paper}" stroke="${c.ink}" stroke-width="1.5" ${extra}/>
    <text class="big" x="${x + w / 2}" y="${y + 31}" text-anchor="middle" font-size="${narrow ? 17 : 23}">${count(value)}</text>
    <text x="${x + w / 2}" y="${y + 51}" text-anchor="middle" font-size="${narrow ? 9.5 : 10.5}" letter-spacing=".06em">${name}</text>`;
  const pipe = (a, b) => `<path d="M${a} ${y + bh / 2}H${b - 9}" stroke="${c.ink}" stroke-width="4"/>${arrow(b, y + bh / 2, 0, c.ink)}`;
  const left = 2 + bw / 2, right = W - 2 - bw / 2, jt = y, jb = y + bh;
  return `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Two feedback loops. Reinforcing: more adopters push more neighbours over their threshold${looped ? "" : " (switched off)"}. Balancing: as adoption spreads, fewer people are left to adopt.">
    <path d="M${right} ${y}C${right} 12 ${mid + 16} 12 ${mid + 16} ${jt - 8}" fill="none" stroke="${red}" stroke-width="3" ${dash}/>${arrow(mid + 16, jt - 1, 90, red)}
    <path d="M${left} ${y + bh}C${left} ${H - 10} ${mid - 16} ${H - 10} ${mid - 16} ${jb + 8}" fill="none" stroke="${c.ink}" stroke-width="1.5"/>${arrow(mid - 16, jb + 1, -90, c.ink)}
    ${pipe(2 + bw, mid - jw / 2)}${pipe(mid + jw / 2, W - 2 - bw)}
    ${box(2, bw, narrow ? "NOT YET" : "NOT YET ADOPTED", off)}${box(mid - jw / 2, jw, narrow ? "NEW" : "ADOPTED THIS STEP", joining, 'stroke-dasharray="4 3"')}${box(W - 2 - bw, bw, "ADOPTERS", on)}
    <text x="${right}" y="14" text-anchor="end" font-size="${narrow ? 10 : 11.5}" dx="${bw / 2}"><tspan font-weight="700" fill="${looped ? "#b53c12" : c.soft}">R</tspan> ${narrow ? "REINFORCING" : "REINFORCING: MORE ADOPTERS PUSH MORE NEIGHBOURS OVER THEIR THRESHOLD"}</text>
    <text x="2" y="${H - 4}" font-size="${narrow ? 10 : 11.5}"><tspan font-weight="700">B</tspan> ${narrow ? "BALANCING" : "BALANCING: AS ADOPTION SPREADS, FEWER PEOPLE ARE LEFT TO ADOPT"}</text></svg>`;
}

function chart(W, H, run, step, actions, c, large) {
  const l = large ? 52 : 6, r = 10, t = large ? 16 : 8, b = large ? 28 : 16, last = Math.max(run.size.length - 1, 1);
  const x = (s) => l + (s / last) * (W - l - r), y = (v) => H - b - (v / run.n) * (H - t - b);
  const line = (from, to) => { let d = ""; const jump = Math.max(1, Math.floor((to - from) / 400)); for (let s = from; s <= to; s += jump) d += `${d ? "L" : "M"}${x(s).toFixed(1)} ${y(run.size[s]).toFixed(1)}`; return d + (to > from ? `L${x(to).toFixed(1)} ${y(run.size[to]).toFixed(1)}` : ""); };
  const marks = large ? [...new Set(actions.map((a) => a.step))].filter((s) => s <= last).map((s) => `<path d="M${x(s)} ${t}V${H - b}" stroke="${c.soft}" stroke-dasharray="2 4"/><text x="${x(s) + 4}" y="${t + 9}" font-size="9.5">YOU, STEP ${s}</text>`).join("") : "";
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Adopters over time: ${count(run.size[step])} of ${count(run.n)} at step ${step}.">
    <path d="M${l} ${t}V${H - b}H${W - r}" fill="none" stroke="${c.ink}" stroke-width="1.5"/>${large ? `<path d="M${l} ${y(run.n)}H${W - r}" stroke="${c.deep}"/><text x="${l - 6}" y="${y(run.n) + 4}" text-anchor="end" font-size="10.5">${count(run.n)}</text><text x="${l - 6}" y="${y(0) + 1}" text-anchor="end" font-size="10.5">0</text>` : ""}
    ${marks}${run.seen ? `<path d="${line(0, last)}" fill="none" stroke="${c.hair}" stroke-width="1.5" stroke-dasharray="3 4"/>` : ""}<path d="${line(0, Math.min(step, last))}" fill="none" stroke="${c.orange}" stroke-width="${large ? 3 : 2.5}"/>
    <circle cx="${x(Math.min(step, last))}" cy="${y(run.size[Math.min(step, last)])}" r="${large ? 5 : 4}" fill="${c.orange}" stroke="${c.ink}" stroke-width="1.5"/>
    <text x="${l}" y="${H - b + (large ? 16 : 12)}" font-size="${large ? 10.5 : 9.5}">${large ? "STEP 0" : "ADOPTERS OVER TIME"}</text><text x="${W - r}" y="${H - b + (large ? 16 : 12)}" text-anchor="end" font-size="${large ? 10.5 : 9.5}">${large ? "STEP " : ""}${last}</text>${large ? `<text x="${(l + W) / 2}" y="${H - b + 16}" text-anchor="middle" font-size="10.5">ADOPTERS OVER TIME (THE STOCK)</text>` : ""}</svg>`;
}

function strip(W, run, c, large) {
  const H = large ? 58 : 34, top = Math.max(16, Math.ceil((run.window[1] ?? 0) * 1.12), Math.ceil(run.average * 1.1)), x = (z) => 4 + (z / top) * (W - 8), y = large ? 24 : 10, h = large ? 16 : 12;
  const [a, b] = run.window, z = run.average, open = run.window.length === 2;
  const say = !open ? "NO CASCADE WINDOW AT THIS THRESHOLD: NO AVERAGE DEGREE IS ENOUGH" : z < a ? "BELOW THE CASCADE WINDOW: THE NETWORK IS TOO SPARSE" : z > b ? "ABOVE THE CASCADE WINDOW: AT HIGH DEGREE, ONE ADOPTER COUNTS FOR LITTLE" : "INSIDE THE CASCADE WINDOW";
  return `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Average degree ${z.toFixed(1)}. ${open ? `Cascades are possible between ${a.toFixed(1)} and ${b.toFixed(1)}.` : ""} ${say.toLowerCase()}.">
    ${large ? `<text x="4" y="13" font-size="10.5">${say}</text><text x="${W - 4}" y="13" text-anchor="end" font-size="10.5">${W > 640 && say.length < 62 ? "AVERAGE DEGREE" : ""}</text>` : ""}<rect x="4" y="${y}" width="${W - 8}" height="${h}" fill="${c.deep}"/>${open ? `<rect x="${x(a)}" y="${y}" width="${x(b) - x(a)}" height="${h}" fill="${c.pale}" stroke="${c.ink}"/>` : ""}
    <path d="M${x(z)} ${y - 5}V${y + h + 5}" stroke="${c.ink}" stroke-width="3"/>
    <text x="4" y="${H - 2}" font-size="${large ? 10.5 : 9.5}">0</text>${open && large ? `<text x="${Math.max(x(a), 22)}" y="${H - 2}" font-size="10.5">${a.toFixed(1)}</text><text x="${x(b)}" y="${H - 2}" text-anchor="middle" font-size="10.5">${b.toFixed(1)}</text>` : ""}<text x="${W - 4}" y="${H - 2}" text-anchor="end" font-size="${large ? 10.5 : 9.5}">${top}</text></svg>`;
}

export function createLoops(body, { onSwitch }) {
  const host = body.appendChild(el(`<div class="loops"><div class="diagram"></div><div class="switchrow"><button class="pill" role="switch" aria-checked="true"><i></i><span>Reinforcing loop</span></button><span class="why"></span></div><div class="chart"></div><div class="strip"></div></div>`));
  const q = (s) => host.querySelector(s), pill = q(".pill");
  pill.onclick = (e) => { e.stopPropagation(); onSwitch(pill.getAttribute("aria-checked") !== "true"); };
  return {
    draw({ run, step, actions, looped, network }, large) {
      if (!run) return;
      const c = ink(), W = Math.max(host.clientWidth, 120), s = Math.min(step, run.size.length - 1), on = run.size[s], before = s ? run.on_at.filter((x) => x === s).length : 0;
      q(".diagram").hidden = q(".switchrow").hidden = !large; q(".switchrow").style.display = large ? "" : "none";
      if (large) {
        q(".diagram").innerHTML = diagram(W, { off: run.people[s] - on, joining: before, on, looped }, c);
        pill.setAttribute("aria-checked", String(looped));
        q(".why").textContent = W > 520 ? "The balancing loop has no switch: nobody can adopt twice, so the pool always shrinks." : "The balancing loop has no switch: nobody adopts twice.";
      }
      q(".strip").innerHTML = network === "random" ? strip(W, run, c, large) : large ? `<p class="hint">The cascade window comes from Watts's cascade condition, which holds for random graphs only. There is no such result to show for this network.</p>` : "";
      const H = Math.max(60, q(".chart").clientHeight);
      q(".chart").innerHTML = chart(W, H, run, s, actions, c, large);
    },
    pick: () => null,
  };
}
