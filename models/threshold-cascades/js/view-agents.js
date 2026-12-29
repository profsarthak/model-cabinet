// Agents view: every person as one mark, stacked by how many ties they have.
// Each column fills from the bottom in the order people joined.
import { ink, fit, isOn, isGone, count, percent } from "../../../js/draw.js";

export function createAgents(body) {
  const canvas = body.appendChild(document.createElement("canvas"));
  canvas.setAttribute("role", "img");
  let forRun = null, columns = [], box = null;
  const arrange = (run) => {
    const groups = new Map();
    run.ties.forEach((d, v) => { if (!groups.has(d)) groups.set(d, []); groups.get(d).push(v); });
    let keys = [...groups.keys()].sort((a, b) => a - b).map((d) => ({ label: String(d), from: d, people: groups.get(d) }));
    const room = 14;
    if (keys.length > room) {      // long tails: gather the best-connected into one last column
      const rest = keys.slice(room - 1);
      keys = [...keys.slice(0, room - 1), { label: `${rest[0].from}+`, from: rest[0].from, people: rest.flatMap((k) => k.people) }];
    }
    const when = (v) => run.on_at[v] ?? Infinity;
    for (const k of keys) k.people.sort((a, b) => when(a) - when(b) || a - b);
    return keys;
  };
  return {
    draw({ run, step, person }, large) {
      if (!run) return;
      if (forRun !== run) { columns = arrange(run); forRun = run; }
      const { g, w, h } = fit(canvas), c = ink(), top = large ? 30 : 6, foot = large ? 36 : 16, gap = large ? 12 : 6;
      const high = h - top - foot, wide = Math.min((w - gap * (columns.length - 1)) / columns.length, large ? 260 : 130), most = Math.max(...columns.map((k) => k.people.length));
      let cell = Math.min(large ? 16 : 9, wide);
      while (cell > 0.7 && Math.floor(wide / cell) * Math.floor(high / cell) < most) cell *= 0.985;
      const across = Math.max(1, Math.floor(wide / cell)), mark = cell > 3 ? cell - 1 : cell * 0.86, left = (w - columns.length * wide - (columns.length - 1) * gap) / 2;
      box = { left, wide, gap, cell, across, floor: h - foot };
      g.textAlign = "center"; g.font = `400 ${large ? 11 : 9}px ${getComputedStyle(document.body).getPropertyValue("--font-mono")}`;
      columns.forEach((k, q) => {
        const x0 = left + q * (wide + gap), middle = x0 + (across * cell) / 2;
        let on = 0, here = 0;
        k.people.forEach((v, m) => {
          const x = x0 + (m % across) * cell, y = box.floor - (Math.floor(m / across) + 1) * cell;
          if (isGone(run, v, step)) return;
          here++;
          const is = isOn(run, v, step); if (is) on++;
          g.fillStyle = is ? (run.on_at[v] === step && step > 0 ? c.ink : c.orange) : k.from === 0 ? c.none : c.hair;
          g.fillRect(x, y, mark, mark);
          if (person === v + 1) { g.strokeStyle = c.ink; g.lineWidth = 2; g.strokeRect(x - 2.5, y - 2.5, mark + 5, mark + 5); }
        });
        g.fillStyle = c.ink; g.fillRect(x0, box.floor + 1, across * cell, 1.5);
        g.fillStyle = c.soft; g.fillText(k.label, middle, box.floor + (large ? 16 : 11));
        if (large) { const tall = Math.ceil(k.people.length / across) * cell; g.fillStyle = on ? c.ink : c.soft; g.fillText(here ? (wide > 44 ? percent(on / here) : `${Math.round((100 * on) / here)}%`) : "", middle, Math.max(12, box.floor - tall - 8)); }
      });
      if (large) { g.fillStyle = c.soft; g.fillText("DEGREE (NUMBER OF TIES)", w / 2, h - 5); }
      canvas.setAttribute("aria-label", `All ${count(run.n)} people, stacked by degree. At step ${step}, ${columns.map((k) => `degree ${k.label}: ${percent(k.people.filter((v) => isOn(run, v, step)).length / k.people.length)} adopted`).join("; ")}.`);
    },
    pick(px, py) {
      if (!box) return null;
      const q = Math.floor((px - box.left) / (box.wide + box.gap)), k = columns[q];
      if (!k) return null;
      const a = Math.floor((px - box.left - q * (box.wide + box.gap)) / box.cell), b = Math.floor((box.floor - py) / box.cell);
      const v = a >= 0 && a < box.across && b >= 0 ? k.people[b * box.across + a] : undefined;
      return v === undefined ? null : v + 1;
    },
    canvas,
  };
}
