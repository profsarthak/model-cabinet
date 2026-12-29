// Network view: a sample of people around the first one, and the ties between them.
import { ink, cats, fit, isOn, isGone, count } from "../../../js/draw.js";

// A spring layout (Fruchterman & Reingold 1991): ties pull, everyone pushes. The start
// depends only on the number of people, so the same run is always drawn the same way.
function place(n, { i, j }) {
  let s = 12345 + n;
  const chance = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  const x = new Float64Array(n), y = new Float64Array(n), mx = new Float64Array(n), my = new Float64Array(n);
  for (let v = 0; v < n; v++) { const a = v * 2.39996, r = 0.55 * Math.sqrt((v + 0.5) / n); x[v] = r * Math.cos(a) + 0.03 * chance(); y[v] = r * Math.sin(a) + 0.03 * chance(); }
  const k = 1 / Math.sqrt(n), rounds = 220;
  if (i.length) for (let r = 0; r < rounds; r++) {
    for (let v = 0; v < n; v++) { mx[v] = -x[v] * k * 0.55; my[v] = -y[v] * k * 0.55; }
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      const dx = x[a] - x[b], dy = y[a] - y[b], f = (k * k) / (dx * dx + dy * dy + 1e-6);
      mx[a] += dx * f; my[a] += dy * f; mx[b] -= dx * f; my[b] -= dy * f;
    }
    for (let e = 0; e < i.length; e++) {
      const a = i[e] - 1, b = j[e] - 1, dx = x[a] - x[b], dy = y[a] - y[b], f = Math.sqrt(dx * dx + dy * dy) / k;
      mx[a] -= dx * f; my[a] -= dy * f; mx[b] += dx * f; my[b] += dy * f;
    }
    const most = 0.12 * (1 - r / (rounds + 1));
    for (let v = 0; v < n; v++) { const len = Math.hypot(mx[v], my[v]) + 1e-9, go = Math.min(len, most) / len; x[v] += mx[v] * go; y[v] += my[v] * go; }
  }
  const lo = (a) => a.reduce((p, q) => Math.min(p, q), Infinity), hi = (a) => a.reduce((p, q) => Math.max(p, q), -Infinity);
  const [x0, x1, y0, y1] = [lo(x), hi(x), lo(y), hi(y)];
  const px = Array.from(x, (v) => (v - x0) / (x1 - x0 || 1)), py = Array.from(y, (v) => (v - y0) / (y1 - y0 || 1));
  const wide = 0.031, tall = 0.048;              // nudge apart anyone who would be drawn on top of someone else
  for (let r = 0; r < 60; r++) for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const dx = (px[a] - px[b]) / wide, dy = (py[a] - py[b]) / tall, d = Math.sqrt(dx * dx + dy * dy);
    if (d >= 1) continue;
    const go = (1 - d) / 2.2, ux = d > 1e-6 ? dx / d : 1, uy = d > 1e-6 ? dy / d : 0;
    px[a] += ux * go * wide; px[b] -= ux * go * wide; py[a] += uy * go * tall; py[b] -= uy * go * tall;
  }
  const keep = (v) => Math.max(0, Math.min(1, v));
  return { x: px.map(keep), y: py.map(keep) };
}

const placed = new WeakMap();                    // one layout per run, shared by every drawing of it

export function createNetwork(body) {
  const canvas = body.appendChild(document.createElement("canvas"));
  canvas.setAttribute("role", "img");
  let places = null, spots = [];
  return {
    draw({ run, step, person, groups }, large) {
      if (!run) return;
      if (!placed.has(run)) placed.set(run, place(run.drawn.length, run.shapes[0]));
      places = placed.get(run);
      const { g, w, h } = fit(canvas), c = ink(), pad = large ? 22 : 12, size = Math.max(0.6, Math.min(1, w / 690));
      const X = (k) => pad + places.x[k] * (w - 2 * pad), Y = (k) => pad + places.y[k] * (h - 2 * pad);
      const shape = run.shapes.findLast((s) => s.step <= step);
      const on = run.drawn.map((v) => isOn(run, v - 1, step)), gone = run.drawn.map((v) => isGone(run, v - 1, step));
      for (const both of [false, true]) {
        g.beginPath();
        for (let e = 0; e < shape.i.length; e++) {
          const a = shape.i[e] - 1, b = shape.j[e] - 1;
          if ((on[a] && on[b]) === both) { g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); }
        }
        g.strokeStyle = both ? c.pale : c.hair; g.lineWidth = both ? 1.4 * size + 0.3 : 0.8; g.stroke();
      }
      const hue = groups ? cats() : null, seen = new Map();      // colour the six communities most common among those drawn
      if (groups) for (const v of run.drawn) seen.set(groups.group[v - 1], (seen.get(groups.group[v - 1]) ?? 0) + 1);
      const shown = [...seen].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 6).map(([k]) => k);
      spots = [];
      run.drawn.forEach((v, k) => {
        const r = size * (3.1 + 1.05 * Math.sqrt(Math.min(run.ties[v - 1], 60)));
        spots.push([X(k), Y(k), r, v]);
        g.beginPath(); g.arc(X(k), Y(k), r, 0, 7);
        if (gone[k]) { g.setLineDash([2, 2]); g.strokeStyle = c.none; g.lineWidth = 1; g.stroke(); g.setLineDash([]); return; }
        const rank = groups ? shown.indexOf(groups.group[v - 1]) : -1, line = groups ? (rank >= 0 ? hue[rank] : c.none) : c.ink;
        g.fillStyle = on[k] ? (groups ? line : c.orange) : c.paper; g.fill();
        g.strokeStyle = line; g.lineWidth = groups && !on[k] ? 2 : large ? 1.3 : 0.9; g.stroke();
        if (on[k] && run.on_at[v - 1] === step && step > 0) { g.beginPath(); g.arc(X(k), Y(k), r + 3 * size + 0.5, 0, 7); g.strokeStyle = c.ink; g.lineWidth = 1; g.stroke(); }
        if (person === v) { g.beginPath(); g.rect(X(k) - r - 5, Y(k) - r - 5, 2 * r + 10, 2 * r + 10); g.strokeStyle = c.ink; g.lineWidth = 2; g.stroke(); }
      });
      canvas.setAttribute("aria-label", `${count(run.drawn.length)} of ${count(run.n)} people drawn. ${count(on.filter(Boolean).length)} of those drawn have adopted by step ${step}.`);
    },
    pick(px, py) {
      let best = null, near = 14;
      for (const [x, y, r, v] of spots) { const d = Math.hypot(x - px, y - py) - r; if (d < near) { near = d; best = v; } }
      return best;
    },
    canvas,
  };
}
