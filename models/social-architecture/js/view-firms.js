// Network view: who employs whom. Every firm is a star, its owner in the middle and its
// workers around them. The unemployed wait underneath.
import { ink, fit, count } from "../../../js/draw.js";
import { state } from "./state.js";

// Firms from the largest down, each placed at the free spot nearest the middle.
function pack(sizes, aspect) {
  const put = [];
  for (const r of sizes) {
    let x = 0, y = 0;
    for (let k = 0; k < 20000; k++) {
      const a = k * 2.39996, far = 0.42 * Math.sqrt(k);
      x = far * Math.cos(a) * aspect; y = far * Math.sin(a);
      if (!put.some((p) => (p[0] - x) ** 2 + (p[1] - y) ** 2 < (p[2] + r + 0.35) ** 2)) break;
    }
    put.push([x, y, r]);
  }
  return put;
}
const radius = (staff) => 1.15 + 0.62 * Math.sqrt(staff);          // in units of one worker's spacing

export function createFirms(body) {
  const canvas = body.appendChild(document.createElement("canvas"));
  canvas.setAttribute("role", "img");
  let spots = [], kept = new WeakMap();
  return {
    draw({ run, step, person }, large) {
      if (!run) return;
      const { g, w, h } = fit(canvas), c = ink(), now = state(run, step), pad = large ? 14 : 8, idle = [], bosses = [], crews = new Map();
      now.kind.forEach((k, v) => { if (k === 1) idle.push(v); else if (k === 3) { bosses.push(v); crews.set(v, []); } });
      now.employer.forEach((b, v) => { if (b) crews.get(b - 1).push(v); });
      bosses.sort((a, b) => now.staff[b] - now.staff[a] || a - b);
      // The unemployed, in rows along the bottom.
      const wide = w - 2 * pad, all = bosses.length === 0, dot = Math.max(1.6, Math.min(large ? 8 : 5, Math.sqrt((wide * (h - 2 * pad) * (all ? 0.75 : 0.42)) / run.n))), step1 = dot * 1.25, across = Math.max(1, Math.floor(wide / step1)), rows = Math.ceil(idle.length / across), deep = rows * step1;
      spots = [];
      const small = dot * 0.36, mark = (x, y, r, v) => { spots.push([x, y, r, v]); if (person === v + 1) { g.beginPath(); g.rect(x - r - 4, y - r - 4, 2 * r + 8, 2 * r + 8); g.strokeStyle = c.ink; g.lineWidth = 2; g.stroke(); } };
      g.strokeStyle = c.none; g.fillStyle = c.paper; g.lineWidth = Math.max(0.7, dot / 7);
      idle.forEach((v, k) => { const x = pad + ((k % across) + 0.5) * step1, y = h - pad - (Math.floor(k / across) + 0.5) * step1; g.beginPath(); g.arc(x, y, small, 0, 7); g.fill(); g.stroke(); });
      // The firms, scaled to the room above.
      if (bosses.length) {
        const room = h - 2 * pad - deep - (rows ? 10 : 0), shape = Math.max(0.6, Math.min(2.2, wide / Math.max(room, 40))), key = `${step}:${shape.toFixed(1)}`;
        if (!kept.has(run)) kept.set(run, new Map());
        const store = kept.get(run); if (!store.has(key)) store.set(key, pack(bosses.map((v) => radius(now.staff[v])), Math.sqrt(shape)));
        const put = store.get(key), lo = [0, 1].map((q) => Math.min(...put.map((p) => p[q] - p[2]))), hi = [0, 1].map((q) => Math.max(...put.map((p) => p[q] + p[2])));
        const unit = Math.min(wide / (hi[0] - lo[0]), room / (hi[1] - lo[1]), dot * 2.2), cx = w / 2 - (unit * (lo[0] + hi[0])) / 2, cy = pad + room / 2 - (unit * (lo[1] + hi[1])) / 2, spoke = unit > 3.2;
        bosses.forEach((b, k) => {
          const x = cx + put[k][0] * unit, y = cy + put[k][1] * unit, crew = crews.get(b), at = crew.map((_, q) => { const a = q * 2.39996, far = unit * (0.95 + 0.62 * Math.sqrt(q)); return [x + far * Math.cos(a), y + far * Math.sin(a)]; });
          if (spoke) { g.beginPath(); for (const [a, d] of at) { g.moveTo(x, y); g.lineTo(a, d); } g.strokeStyle = c.hair; g.lineWidth = 0.6; g.stroke(); }
          g.fillStyle = c.ink; at.forEach(([a, d]) => { g.beginPath(); g.arc(a, d, unit * 0.24, 0, 7); g.fill(); });
          at.forEach(([a, d], q) => mark(a, d, unit * 0.24, crew[q]));
          g.beginPath(); g.arc(x, y, unit * 0.52, 0, 7); g.fillStyle = c.orange; g.fill(); g.strokeStyle = c.ink; g.lineWidth = Math.max(0.6, unit * 0.09); g.stroke(); mark(x, y, unit * 0.52, b);
        });
      }
      idle.forEach((v, k) => mark(pad + ((k % across) + 0.5) * step1, h - pad - (Math.floor(k / across) + 0.5) * step1, small, v));
      canvas.setAttribute("aria-label", `All ${count(run.n)} actors in month ${step}: ${count(bosses.length)} firms, the largest with ${count(bosses.length ? now.staff[bosses[0]] : 0)} workers, and ${count(idle.length)} unemployed.`);
    },
    pick(px, py) {
      let best = null, near = 12;
      for (const [x, y, r, v] of spots) { const d = Math.hypot(x - px, y - py) - r; if (d < near) { near = d; best = v + 1; } }
      return best;
    },
    canvas,
  };
}
