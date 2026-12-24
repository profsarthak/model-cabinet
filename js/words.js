// The written sections: buttons that set up a run, and the replication figures.
import { ink } from "./draw.js";
const $ = (s) => document.querySelector(s);

export function createWords({ model, S, base, setUp }) {
  document.querySelectorAll(".show").forEach((b) => (b.onclick = () => { const d = JSON.parse(b.dataset.show); setUp({ ...d, step: d.step === "end" ? Infinity : d.step }); }));
  let data = null;
  fetch(new URL(`models/${model.slug}/replication.json`, base)).then((r) => r.json()).then((d) => { data = d; render(); }).catch(() => {});
  const axis = (W, H, l, r, t, b, x, y, xs, ys, name, c) => `${ys.map((v) => `<path d="M${l} ${y(v[0])}H${W - r}" stroke="${c.deep}"/><text x="${l - 6}" y="${y(v[0]) + 4}" text-anchor="end" font-size="10.5">${v[1]}</text>`).join("")}<path d="M${l} ${t}V${H - b}H${W - r}" fill="none" stroke="${c.ink}" stroke-width="1.5"/>${xs.map((v) => `<text x="${x(v[0])}" y="${H - b + 16}" text-anchor="middle" font-size="10.5">${v[1]}</text>`).join("")}<text x="${(l + W - r) / 2}" y="${H - 5}" text-anchor="middle" font-size="10.5">${name}</text>`;

  function windowFigure() {
    const box = $("#fig-window"), W = box.clientWidth, H = 330, l = 40, r = 10, t = 10, b = 40, c = ink(); if (!W) return;
    const x = (p) => l + ((p - 0.09) / 0.17) * (W - l - r), y = (z) => H - b - (z / 16) * (H - b - t), n = data.z.length, w = x(0.11) - x(0.1), h = y(0) - y(0.1) + 0.4;
    let cells = "";
    data.phi.forEach((p, i) => { if (p > 0.251) return; data.z.forEach((z, k) => { const g = data.global[i * n + k] / data.runs; if (g > 0 && z <= 16) cells += `<rect x="${(x(p) - w / 2).toFixed(1)}" y="${(y(z) - h / 2).toFixed(1)}" width="${(w + 0.3).toFixed(1)}" height="${h.toFixed(1)}" fill-opacity="${(0.16 + 0.84 * g).toFixed(2)}"/>`; }); });
    const line = (q) => data.window.filter((v) => v.length === 3).map((v, k) => `${k ? "L" : "M"}${x(v[0]).toFixed(1)} ${y(v[q]).toFixed(1)}`).join("");
    const mine = S.mine.filter((m) => m.phi >= 0.09 && m.phi <= 0.26 && m.z <= 16).map((m) => `<rect x="-4.5" y="-4.5" width="9" height="9" transform="translate(${x(m.phi).toFixed(1)} ${y(m.z).toFixed(1)}) rotate(45)" fill="${m.global ? c.ink : c.paper}" stroke="${c.ink}" stroke-width="1.6"/>`).join("");
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="The cascade window by threshold and average degree. Watts's edges lie on the edges of the shaded region.">${axis(W, H, l, r, t, b, x, y, [0.1, 0.14, 0.18, 0.22, 0.26].map((v) => [v, v.toFixed(2)]), [0, 4, 8, 12, 16].map((v) => [v, v]), "ADOPTION THRESHOLD (AVERAGE DEGREE UPWARDS)", c)}
      <g fill="${c.orange}">${cells}</g><path d="${line(1)}" fill="none" stroke="${c.ink}" stroke-dasharray="4 3"/><path d="${line(2)}" fill="none" stroke="${c.ink}" stroke-dasharray="4 3"/>
      ${data.watts1.map((v) => `<circle cx="${x(v[0]).toFixed(1)}" cy="${y(v[1]).toFixed(1)}" r="4" fill="${c.paper}" stroke="${c.ink}" stroke-width="1.5"/>`).join("")}${mine}</svg>`;
  }
  function oftenFigure() {
    const box = $("#fig-often"), W = box.clientWidth, H = 330, l = 46, r = 12, t = 10, b = 40, c = ink(); if (!W) return;
    const x = (z) => l + ((z - 0.4) / 6.7) * (W - l - r), y = (v) => H - b - v * (H - b - t);
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Share of runs that go global by average degree: this model and Watts's points lie on top of each other.">${axis(W, H, l, r, t, b, x, y, [1, 2, 3, 4, 5, 6, 7].map((v) => [v, v]), [0, 0.25, 0.5, 0.75, 1].map((v) => [v, `${100 * v}%`]), "AVERAGE DEGREE", c)}
      ${data.wattsOften.map((v) => `<circle cx="${x(v[0]).toFixed(1)}" cy="${y(v[1]).toFixed(1)}" r="5.5" fill="none" stroke="${c.ink}" stroke-width="1.5"/>`).join("")}${data.fig2.map((v) => `<circle cx="${x(v[0]).toFixed(1)}" cy="${y(v[1]).toFixed(1)}" r="2.9" fill="${c.orange}"/>`).join("")}</svg>`;
  }
  function render() { if (data) { windowFigure(); oftenFigure(); } }
  new ResizeObserver(render).observe($("#check"));
  return { render };
}
