// Agents view: every actor as one mark, stacked by how much money they hold.
import { ink, fit, count, percent } from "../../../js/draw.js";
import { state } from "./state.js";

const tops = [0, 25, 50, 100, 200, 400, 800, 1600, 3200, Infinity];       // each band ends here
const label = (k) => (k === 0 ? "0" : k === tops.length - 1 ? `${count(tops[k - 1] + 1)}+` : `${count(tops[k - 1] + 1)}–${count(tops[k])}`);

export function createActors(body) {
  const canvas = body.appendChild(document.createElement("canvas"));
  canvas.setAttribute("role", "img");
  let columns = [], box = null;
  return {
    draw({ run, step, person }, large) {
      if (!run) return;
      const { g, w, h } = fit(canvas), c = ink(), now = state(run, step), top = large ? 30 : 6, foot = large ? 36 : 16, gap = large ? 9 : 5;
      columns = tops.map(() => []);
      now.money.forEach((m, v) => columns[tops.findIndex((t) => m <= t)].push(v));
      for (const k of columns) k.sort((a, b) => now.kind[a] - now.kind[b] || a - b);
      const high = h - top - foot, wide = (w - gap * (columns.length - 1)) / columns.length, most = Math.max(run.n * 0.36, ...columns.map((k) => k.length));   // the scale holds still while bars move
      let cell = Math.min(large ? 14 : 8, wide);
      while (cell > 0.7 && Math.floor(wide / cell) * Math.floor(high / cell) < most) cell *= 0.985;
      const across = Math.max(1, Math.floor(wide / cell)), mark = cell > 3 ? cell - 1 : cell * 0.86, colour = [null, c.none, c.ink, c.orange];
      box = { wide, gap, cell, across, floor: h - foot };
      const narrow = wide < 62;
      g.textAlign = "center"; g.font = `400 ${large ? (narrow ? 8.5 : 10.5) : 8}px ${getComputedStyle(document.body).getPropertyValue("--font-mono")}`;
      columns.forEach((k, q) => {
        const x0 = q * (wide + gap), middle = x0 + (across * cell) / 2;
        k.forEach((v, m) => {
          const x = x0 + (m % across) * cell, y = box.floor - (Math.floor(m / across) + 1) * cell;
          g.fillStyle = colour[now.kind[v]]; g.fillRect(x, y, mark, mark);
          if (person === v + 1) { g.strokeStyle = c.ink; g.lineWidth = 2; g.strokeRect(x - 2.5, y - 2.5, mark + 5, mark + 5); }
        });
        g.fillStyle = c.ink; g.fillRect(x0, box.floor + 1, across * cell, 1.5);
        g.fillStyle = c.soft;
        if (large && !narrow) g.fillText(label(q), middle, box.floor + 16); else if (large || q % 3 === 0) g.fillText(q === 0 ? "0" : q === tops.length - 1 ? `${tops[q - 1]}+` : `≤${tops[q]}`, middle, box.floor + 11);
        if (large && k.length) g.fillText(count(k.length), middle, Math.max(12, box.floor - Math.ceil(k.length / across) * cell - 7));
      });
      if (large) { g.fillStyle = c.soft; g.fillText("COINS HELD", w / 2, h - 5); }
      canvas.setAttribute("aria-label", `All ${count(run.n)} actors in month ${step}, stacked by money. ${columns.map((k, q) => (k.length ? `${label(q)} coins: ${count(k.length)}, of whom ${percent(k.filter((v) => now.kind[v] === 3).length / k.length)} capitalists` : "")).filter(Boolean).join("; ")}.`);
    },
    pick(px, py) {
      if (!box) return null;
      const q = Math.floor(px / (box.wide + box.gap)), k = columns[q];
      if (!k) return null;
      const a = Math.floor((px - q * (box.wide + box.gap)) / box.cell), b = Math.floor((box.floor - py) / box.cell);
      const v = a >= 0 && a < box.across && b >= 0 ? k[b * box.across + a] : undefined;
      return v === undefined ? null : v + 1;
    },
    canvas,
  };
}
