// What is particular to threshold cascades: its views, actions, wording and figures. The shared
// page (site/js/page.js) asks for these by name; see the list at the top of that file.
import { ink, count, percent, plural } from "../../../js/draw.js";
import { one } from "../../../js/engine.js";
import { toCsv } from "../../../js/share.js";
import { wilson } from "../../../js/lab.js";
import { createNetwork } from "./view-network.js";
import { createLoops } from "./view-loops.js";
import { createAgents } from "./view-agents.js";

const safe = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const mean = (a) => a.reduce((p, q) => p + q, 0) / a.length;
const flat = (x) => [x ?? []].flat();
const top = (a) => a.reduce((p, q) => Math.max(p, q), 0);

export function settingsText(model, S) {
  const kind = S.params.network === "upload" ? `uploaded (${String(S.file?.name).replace(/[^\w .()-]/g, "_")})` : model.networks.find((k) => k.key === S.params.network).name.toLowerCase();
  const p = Object.fromEntries(model.params.map((q) => [q.key, S.params[q.key]]));
  return `${kind[0].toUpperCase() + kind.slice(1)} network, population ${count(S.run.n)}, average degree ${S.run.average.toFixed(2)}, threshold ${p.phi}${p.sigma ? ` (sd ${p.sigma})` : ""}, ${count(p.seeds)} seed${p.seeds === 1 ? "" : "s"}${p.delay ? `, delay ${p.delay}` : ""}, random seed ${S.seed}${S.actions.length ? `, ${S.actions.length} intervention${S.actions.length > 1 ? "s" : ""}` : ""}`;
}
export function stepsCsv(S) {
  const r = S.run;
  return toCsv([["step", "population", "adopters", "new_adopters", "share"], ...r.size.map((v, t) => [t, r.people[t], v, r.on_at.filter((x) => x === t).length, (v / r.people[t]).toFixed(6)])]);
}
export function agentsCsv(S) {
  const r = S.run, how = { 0: "", 1: "seed", 2: "threshold reached", 3: "shock" };
  return toCsv([["agent", ...(S.file && S.params.network === "upload" ? ["name"] : []), "degree", "threshold", "adopted_at_step", "adopted_because", "removed_at_step"], ...r.on_at.map((v, k) => [k + 1, ...(S.file && S.params.network === "upload" ? [S.file.names[k]] : []), r.ties[k], r.threshold[k], v, how[r.how[k]], r.gone_at[k]])]);
}

function personHtml(p, S) {
  const s = S.step, off = p.on_at === null || p.on_at > s, need = p.need === null || !Number.isFinite(p.need) ? null : p.need;
  const called = S.params.network === "upload" && S.file ? ` (${safe(S.file.names[p.id - 1])})` : "";
  const lines = [`<b>Person ${count(p.id)}</b>${called} has degree ${count(p.ties)}${p.mixed ? " (tied to everyone else)" : ` (${plural(p.ties, "ties")})`}${need === null ? ". They are isolated, so nobody can influence them." : ` and a threshold of ${Number(p.threshold).toFixed(2)}, so they adopt once <b>${plural(need, "neighbours")}</b> ${need === 1 ? "has" : "have"}.`}`];
  if (need !== null) lines.push(need === 1 ? "<b>Vulnerable</b>, in Watts's term: a single adopting neighbour is enough." : "<b>Stable</b>, in Watts's term: no single neighbour can tip them.");
  if (p.gone_at !== null && p.gone_at <= s) lines.push(`Removed at step ${p.gone_at}.`);
  else if (p.how === 1) lines.push("They were a seed: an adopter from the start.");
  else if (!off) lines.push(p.how === 3 ? `A shock made them adopt at step ${p.on_at}.` : `They adopted at step ${p.on_at}${p.saw !== null ? `, after ${plural(p.saw, "neighbours")} had` : ""}.`);
  else lines.push(p.on_at === null ? "They never adopt in this run." : `Not yet an adopter. In this run they adopt at step ${p.on_at}.`);
  const nbs = p.neighbours.map((v, k) => { const gone = p.neighbours_gone[k] !== null && p.neighbours_gone[k] <= s, on = p.neighbours_on[k] !== null && p.neighbours_on[k] <= s; return `<button class="nb ${gone ? "gone" : on ? "on" : ""}" data-v="${v}" aria-label="Person ${v}, ${gone ? "removed" : on ? "adopted" : "not adopted"}">${v}</button>`; }).join("");
  return lines.map((x) => `<p>${x}</p>`).join("") + (nbs ? `<div class="nbs">${nbs}${p.more ? `<span class="hint">and ${count(p.more)} more</span>` : ""}</div>` : "");
}

// The large number, the sentence beside it and the line below.
function headline(S, model) {
  const r = S.run, s = S.step, end = s === r.last;
  const share = r.size[s] / r.people[s], big = share > model.global, starters = S.params.seeds;
  const who = starters === 1 ? "One seed" : `${count(starters)} seeds`, helped = S.actions.some((a) => a.do === "shock");
  const say = r.last === 0 ? "No cascade: the seed convinced nobody." : s === 0 ? `${who} ${starters === 1 ? "has" : "have"} adopted. Press play to see who follows.` : !end ? `${plural(Math.max(0, r.size[s] - r.size[s - 1] + (r.people[s - 1] - r.people[s])), "people")} adopted this step.` : big ? `${helped ? "The cascade went global" : `${who} set off a global cascade`}.` : `The cascade stalled at ${plural(r.size[s], "people")}.`;
  const sub = `${count(r.size[s])} of ${count(r.people[s])} people have adopted by step ${s}. ${end ? `A cascade counts as global here above ${100 * model.global}% of the population.` : ""}${r.stopped ? " Stopped at 5,000 steps." : ""}`;
  return { number: percent(share), dull: end && !big, say, sub };
}

const actionOut = (a) => ({ shock: () => `shock:${a.people}`, remove_hub: () => "hub", move_ties: () => `rewire:${a.share}`, change: () => `loop:${a.to.reinforcing ? "on" : "off"}` })[a.do]();
function actionIn(what, x) {
  if (what === "shock" && Number(x) >= 1) return { do: "shock", people: Number(x) };
  if (what === "hub") return { do: "remove_hub" };
  if (what === "rewire" && Number(x) >= 0) return { do: "move_ties", share: Number(x) };
  if (what === "loop" && (x === "on" || x === "off")) return { do: "change", to: { reinforcing: x === "on" } };
  return null;
}
const actionText = (a) => ({ shock: () => `Shock: ${plural(a.people, "people")} made to adopt`, remove_hub: () => "Largest hub removed", move_ties: () => `${Math.round(a.share * 100)}% of ties rewired`, change: () => `Reinforcing loop ${a.to.reinforcing ? "back on" : "off"}` })[a.do]();

export default function ({ model }) {
  const limit = model.global;
  return {
    authors: "Watts",
    warmUp: "invisible(page_run(list(n = 500), 1, list()))",
    views: { network: createNetwork, agents: createAgents, loops: createLoops },
    pointable: ["network", "agents"],
    loop: "reinforcing",
    code: ["networks.R", "rules.R"],
    changed: (S) => Boolean(S.actions.length || S.params.network !== "random" || S.params.delay !== 0),
    kept: (s) => ({ ...s, stopped: one(s.stopped), n: one(s.n), share: one(s.share), average: one(s.average), first: flat(s.first), window: flat(s.window), size: flat(s.size), people: flat(s.people), drawn: flat(s.drawn),
      last: flat(s.size).length - 1, shapes: s.shapes.map((x) => ({ step: one(x.step), i: x.i ?? [], j: x.j ?? [] })) }),
    // Plain Watts runs are marked on the replication figure.
    onRun(S) { const p = S.params; if (p.network === "random" && !p.sigma && !p.delay && p.seeds === 1 && !S.actions.length) S.mine = [...S.mine.slice(-199), { phi: p.phi, z: p.z, global: S.run.share > limit }]; },
    acts: [
      { id: "shock", name: (S) => (S.run ? `Shock: make ${plural(Math.max(1, Math.round(S.run.n / 1000)), "people")} adopt` : "Shock"), make: (S) => ({ do: "shock", people: Math.max(1, Math.round(S.run.n / 1000)) }) },
      { id: "hub", name: () => "Remove the largest hub", make: () => ({ do: "remove_hub" }) },
      { id: "move", name: () => "Rewire 10% of ties", make: () => ({ do: "move_ties", share: 0.1 }), off: (S) => S.params.network === "mixed" }],
    actionText, actionOut, actionIn,
    isTheirs: "This is the network in Watts's Figures 1 to 3.", notTheirs: "Not in Watts's paper.",
    range: "Paper's range", noRule: "Watts has no such rule, so this starts at 0.", notHere: "This rule is not in Watts's model, so there is no published result to compare with.", outside: "Outside the range in the paper",
    person: { ask: "Click any node in the network view or any mark in the agents view, or type a number.", html: personHtml, kept: (p) => Object.fromEntries(Object.entries(p).map(([k, x]) => [k, k.startsWith("neighbours") ? flat(x) : one(x)])) },
    headline: (S) => headline(S, model),
    facts(S) {
      const r = S.run, m = S.measures, f = (x, d) => (x === null || x === undefined ? "…" : Number(x).toFixed(d));
      return [["Average degree", f(r.average, 2), "ties per person"], ["Maximum degree", count(Math.max(...[top(r.ties)])), "the largest hub"], ["Clustering coefficient", m ? f(m.clustering, 3) : "…", "how often two of a person's neighbours know each other"], ["Average path length", m ? f(m.path_length, 1) : "…", "ties between two people, by the shortest route"], ["Giant component", m ? percent(m.largest_piece) : "…", "share of people in the largest connected piece"],
    ...(S.groups ? [["Communities", count(S.groups.groups), "groups more densely tied inside than out (Louvain method)"], ["Modularity", f(S.groups.modularity, 2), "how cleanly the network splits into them; 0 is no better than chance"]] : [])].map(([a, b, c]) => `<dt>${a}<span>${c}</span></dt><dd>${b}</dd>`).join("");
    },
    drawn: (S) => (S.groups ? `Colours: the six communities most common in this sample. Filled: adopted` : `${count(S.run.drawn.length)} of ${count(S.run.n)} nodes drawn, sampled outwards from the seed and the largest hub`),
    settingsText: (S) => settingsText(model, S), stepsCsv, agentsCsv,
    pictureLine: (S) => `${percent(S.run.size[S.step] / S.run.people[S.step])} have adopted.`,
    // The end of the exported script: what to print, what must match, and a chart.
    script: { series: (S) => S.run.size, r: "result$size", what: "The number of adopters at each step", print: "data.frame(step = seq_along(result$size) - 1, adopters = result$size, population = result$people)",
      plot: 'seq_along(result$size) - 1, result$size, type = "s", xlab = "Step", ylab = "Adopters"' },
    lab: {
      size: (S) => Math.max(1, Math.min(8, Math.round(20000 / Math.max(S.run.n, 500)))),
      row: (r, q) => ({ share: flat(r.share)[q], steps: flat(r.steps)[q], adopters: flat(r.adopters)[q] }),
      columns: ["final_share", "adopters", "steps"], cells: (r) => [r.share, r.adopters, r.steps], value: (r) => r.share,
      mini: createNetwork, draw: (view, run, step) => view.draw({ run, step, person: null, groups: null }, false),
      caption: (run, step) => `step ${step}, ${percent(run.size[step] / run.people[step])} adopted`,
      curve: (run) => run.size.map((v, s) => v / run.people[s]), curves: (a, b) => `Adoption curves. A ends at ${percent(a.share)}, B at ${percent(b.share)}.`, clock: "STEP",
      results: (a, b) => [["Final adoption", percent(a.share), percent(b.share)], ["Steps to finish", a.last, b.last]],
      axis: "FINAL ADOPTION (SHARE OF POPULATION)", histogram: (n) => `Histogram of final adoption over ${n} runs.`, bar: (v, k) => `${5 * k}–${5 * k + 5}% adoption: ${plural(v, "runs")}`, dullBar: (k) => k === 0,
      saysRepeat(runs) {
        const big = runs.filter((x) => x.share > limit), rest = runs.filter((x) => x.share <= limit), [lo, hi] = wilson(big.length, runs.length);
        return `<b>${count(big.length)} of ${count(runs.length)} runs went global: ${percent(big.length / runs.length)}</b> (95% confidence interval ${percent(lo)} to ${percent(hi)}). ${big.length ? `Those reached ${percent(mean(big.map((x) => x.share)))} of the population on average, in ${mean(big.map((x) => x.steps)).toFixed(1)} steps. ` : ""}${rest.length ? `The other ${count(rest.length)} died out with at most ${plural(Math.max(...rest.map((x) => x.adopters)), "adopters")}.` : ""}`;
      },
      range: { z: [0.5, 8], phi: [0.05, 0.35], n: [500, 10000], sigma: [0, 0.2], seeds: [1, 60], delay: [0, 10], moved: [0, 1] },
      band: (S, key) => (S.params.network === "random" && key === "z" ? S.run.window : []),
      line: (values) => values.filter((q) => q > limit).length / values.length, point: (name, v, f) => `${name} ${v}: ${percent(f)} of runs go global`, lines: (name, list) => `Share of runs that go global, by ${name}: ${list}.`,
      saysSweep(sweep, often, by) {
        const [wa, wb] = sweep.window;
        const best = often.reduce((p, q) => (q[1] > p[1] ? q : p));
        return `<b>Line: how often a cascade goes global. Dots: final adoption in each run.</b> ${sweep.window.length ? `The shaded band is Watts's theoretical cascade window, ${wa.toFixed(2)} to ${wb.toFixed(2)}. ` : ""}${sweep.done ? (best[1] ? `Global cascades are most frequent at ${sweep.p.name.toLowerCase()} ${best[0]} (${Math.round(best[1] * by.get(best[0]).length)} of ${by.get(best[0]).length} runs).` : "No run went global anywhere in this range.") : ""}`;
      } },
    figures: { boxes: ["#fig-window", "#fig-often"], draw(data, S, axis) { windowFigure(data, S, axis); oftenFigure(data, axis); } },
  };
}

// ---- The replication figures
function windowFigure(data, S, axis) {
  const box = document.querySelector("#fig-window"), W = box.clientWidth, H = 330, l = 40, r = 10, t = 10, b = 40, c = ink(); if (!W) return;
  const x = (p) => l + ((p - 0.09) / 0.17) * (W - l - r), y = (z) => H - b - (z / 16) * (H - b - t), n = data.z.length, w = x(0.11) - x(0.1), h = y(0) - y(0.1) + 0.4;
  let cells = "";
  data.phi.forEach((p, i) => { if (p > 0.251) return; data.z.forEach((z, k) => { const g = data.global[i * n + k] / data.runs; if (g > 0 && z <= 16) cells += `<rect x="${(x(p) - w / 2).toFixed(1)}" y="${(y(z) - h / 2).toFixed(1)}" width="${(w + 0.3).toFixed(1)}" height="${h.toFixed(1)}" fill-opacity="${(0.16 + 0.84 * g).toFixed(2)}"/>`; }); });
  const line = (q) => data.window.filter((v) => v.length === 3).map((v, k) => `${k ? "L" : "M"}${x(v[0]).toFixed(1)} ${y(v[q]).toFixed(1)}`).join("");
  const mine = S.mine.filter((m) => m.phi >= 0.09 && m.phi <= 0.26 && m.z <= 16).map((m) => `<rect x="-4.5" y="-4.5" width="9" height="9" transform="translate(${x(m.phi).toFixed(1)} ${y(m.z).toFixed(1)}) rotate(45)" fill="${m.global ? c.ink : c.paper}" stroke="${c.ink}" stroke-width="1.6"/>`).join("");
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="The cascade window by threshold and average degree. Watts's edges lie on the edges of the shaded region.">${axis(W, H, l, r, t, b, x, y, [0.1, 0.14, 0.18, 0.22, 0.26].map((v) => [v, v.toFixed(2)]), [0, 4, 8, 12, 16].map((v) => [v, v]), "ADOPTION THRESHOLD (AVERAGE DEGREE UPWARDS)", c)}
    <g fill="${c.orange}">${cells}</g><path d="${line(1)}" fill="none" stroke="${c.ink}" stroke-dasharray="4 3"/><path d="${line(2)}" fill="none" stroke="${c.ink}" stroke-dasharray="4 3"/>
    ${data.watts1.map((v) => `<circle cx="${x(v[0]).toFixed(1)}" cy="${y(v[1]).toFixed(1)}" r="4" fill="${c.paper}" stroke="${c.ink}" stroke-width="1.5"/>`).join("")}${mine}</svg>`;
}
function oftenFigure(data, axis) {
  const box = document.querySelector("#fig-often"), W = box.clientWidth, H = 330, l = 46, r = 12, t = 10, b = 40, c = ink(); if (!W) return;
  const x = (z) => l + ((z - 0.4) / 6.7) * (W - l - r), y = (v) => H - b - v * (H - b - t);
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Share of runs that go global by average degree: this model and Watts's points lie on top of each other.">${axis(W, H, l, r, t, b, x, y, [1, 2, 3, 4, 5, 6, 7].map((v) => [v, v]), [0, 0.25, 0.5, 0.75, 1].map((v) => [v, `${100 * v}%`]), "AVERAGE DEGREE", c)}
    ${data.wattsOften.map((v) => `<circle cx="${x(v[0]).toFixed(1)}" cy="${y(v[1]).toFixed(1)}" r="5.5" fill="none" stroke="${c.ink}" stroke-width="1.5"/>`).join("")}${data.fig2.map((v) => `<circle cx="${x(v[0]).toFixed(1)}" cy="${y(v[1]).toFixed(1)}" r="2.9" fill="${c.orange}"/>`).join("")}</svg>`;
}
