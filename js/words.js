// The written sections: buttons that set up a run, and the replication figures.
import { ink } from "./draw.js";
const $ = (s) => document.querySelector(s);

export function createWords({ model, my, S, base, setUp }) {
  document.querySelectorAll(".show").forEach((b) => (b.onclick = () => { const d = JSON.parse(b.dataset.show); setUp({ ...d, step: d.step === "end" ? Infinity : d.step }); }));
  let data = null;
  fetch(new URL(`models/${model.slug}/replication.json`, base)).then((r) => r.json()).then((d) => { data = d; render(); }).catch(() => {});
  const axis = (W, H, l, r, t, b, x, y, xs, ys, name, c) => `${ys.map((v) => `<path d="M${l} ${y(v[0])}H${W - r}" stroke="${c.deep}"/><text x="${l - 6}" y="${y(v[0]) + 4}" text-anchor="end" font-size="10.5">${v[1]}</text>`).join("")}<path d="M${l} ${t}V${H - b}H${W - r}" fill="none" stroke="${c.ink}" stroke-width="1.5"/>${xs.map((v) => `<text x="${x(v[0])}" y="${H - b + 16}" text-anchor="middle" font-size="10.5">${v[1]}</text>`).join("")}<text x="${(l + W - r) / 2}" y="${H - 5}" text-anchor="middle" font-size="10.5">${name}</text>`;

  function render() { if (data && my.figures.boxes.every((f) => $(f)?.clientWidth)) my.figures.draw(data, S, axis); }
  new ResizeObserver(render).observe($("#check"));
  return { render };
}
