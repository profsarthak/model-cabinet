// Experiments: compare two runs, repeat one setting over many random seeds, or sweep a
// parameter. Results stay labelled with the settings that produced them.
import { ink, count, percent } from "./draw.js";
import { save, toCsv } from "./share.js";
import { one } from "./engine.js";

const $ = (s, from = document) => from.querySelector(s), $$ = (s, from = document) => [...from.querySelectorAll(s)];
// Wilson's 95% interval for a share: sensible even near 0% and 100%.
export function wilson(k, n) { const z = 1.96, p = k / n, m = 1 + (z * z) / n, a = (p + (z * z) / (2 * n)) / m, b = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / m; return [Math.max(0, a - b), Math.min(1, a + b)]; }

export function createLab({ model, my, S, ask, describe }) {
  let job = 0, pinned = null, repeats = null, sweep = null;
  const its = my.lab, about = () => ({ params: { ...S.params }, actions: [...S.actions], text: my.settingsText(S) });
  const same = (x) => JSON.stringify([x.params, x.actions]) === JSON.stringify([S.params, S.actions]);

  const warn = (which, text) => { const n = $(`#${which}-warn`); n.textContent = text; n.hidden = !text; };

  // ---- Tabs
  $$("#lab .labtabs button").forEach((b) => (b.onclick = () => { $$("#lab .labtabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b))); $$("#lab .pane").forEach((p) => (p.hidden = p.dataset.pane !== b.dataset.pane)); render(); }));

  // ---- Many runs, a few at a time, so the page stays alive and can be stopped
  async function batch(list, tick) {
    const mine = ++job, out = [];
    $$("#lab .go").forEach((b) => (b.disabled = true)); $$("#lab .stop").forEach((b) => (b.hidden = false));
    try {
      const size = its.size(S);
      for (let k = 0; k < list.length; ) {
        const group = [list[k]]; while (group.length < size && k + group.length < list.length && list[k + group.length].params === list[k].params) group.push(list[k + group.length]);
        const r = await ask("page_batch", group[0].params, group.map((g) => g.seed), group[0].actions);
        if (mine !== job) return null;
        if (r.blocked) return { blocked: Object.values(r.blocked).map(one)[0] };
        group.forEach((g, q) => out.push({ ...g, ...its.row(r, q) }));
        k += group.length; tick(k / list.length, out);
      }
      return out;
    } finally { if (mine === job) { $$("#lab .go").forEach((b) => (b.disabled = false)); $$("#lab .stop").forEach((b) => (b.hidden = true)); } }
  }
  const stop = () => { job++; $$("#lab .go").forEach((b) => (b.disabled = false)); $$("#lab .stop").forEach((b) => (b.hidden = true)); $$("#lab .bar i").forEach((i) => (i.style.width = 0)); };
  $$("#lab .stop").forEach((b) => (b.onclick = stop));

  // ---- Compare
  const small = [its.mini($("#net-a")), its.mini($("#net-b"))];
  $("#pin").onclick = () => { pinned = { ...about(), seed: S.seed, run: S.run }; render(); };
  function drawCompare() {
    $("#compare-body").hidden = !pinned; $("#compare-hint").hidden = Boolean(pinned);
    if (!pinned || !S.run) return;
    const c = ink(), a = pinned.run, b = S.run, T = Math.max(a.last, b.last) || 1, t = S.step, W = $("#compare-chart").clientWidth || 600, H = 190;
    // One clock for both; once the live run has finished, show how the pinned one ended too.
    const step = (r) => (t >= b.last ? r.last : Math.min(t, r.last));
    for (const [id, r, name] of [["#cap-a", a, "A, pinned"], ["#cap-b", b, "B, live"]]) $(id).textContent = `${name}: ${its.caption(r, step(r))}`;
    its.draw(small[0], a, step(a)); its.draw(small[1], b, step(b));
    const x = (s) => 44 + (s / T) * (W - 60), y = (v) => H - 26 - v * (H - 44);
    const line = (r) => { const all = its.curve(r), jump = Math.max(1, Math.floor(all.length / 400)); let d = ""; all.forEach((v, s) => { if (s % jump === 0 || s === all.length - 1) d += `${d ? "L" : "M"}${x(s).toFixed(1)} ${y(v).toFixed(1)}`; }); return `${d}L${x(T)} ${y(all.at(-1)).toFixed(1)}`; };
    $("#compare-chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${its.curves(a, b)}"><path d="M44 18V${H - 26}H${W - 16}" fill="none" stroke="${c.ink}" stroke-width="1.5"/>
      <text x="38" y="22" text-anchor="end" font-size="10.5">100%</text><text x="38" y="${H - 25}" text-anchor="end" font-size="10.5">0%</text><text x="44" y="${H - 9}" font-size="10.5">${its.clock} 0${its.curveName ? ` · ${its.curveName}` : ""}</text><text x="${W - 16}" y="${H - 9}" text-anchor="end" font-size="10.5">${T}</text>
      <path d="${line(a)}" fill="none" stroke="${c.ink}" stroke-width="2" stroke-dasharray="6 4"/><path d="${line(b)}" fill="none" stroke="${c.orange}" stroke-width="3"/></svg>`;
    const rows = [["Settings", "A (pinned)", "B (live)"]];
    for (const p of model.params) if (pinned.params[p.key] !== S.params[p.key]) rows.push([p.name, pinned.params[p.key], S.params[p.key]]);
    if (model.networks && pinned.params.network !== S.params.network) rows.push(["Network", pinned.params.network.replace("_", " "), S.params.network.replace("_", " ")]);
    if (pinned.seed !== S.seed) rows.push(["Random seed", pinned.seed, S.seed]);
    if (JSON.stringify(pinned.actions) !== JSON.stringify(S.actions)) rows.push(["Interventions", describe(pinned.actions), describe(S.actions)]);
    if (rows.length === 1) rows.push(["Nothing differs yet", "change a setting", "to make B different"]);
    rows.push(...its.results(a, b));
    $("#compare-table").innerHTML = rows.map((r, k) => `<tr>${r.map((v, q) => (k === 0 || q === 0 ? `<th scope="${k === 0 ? "col" : "row"}">${v}</th>` : `<td>${v}</td>`)).join("")}</tr>`).join("");
  }

  // ---- Repeat
  $("#repeat-go").onclick = async () => {
    const at = about(), many = Number($("#repeat-n").value); repeats = null; warn("repeat", ""); render();
    const r = await batch(Array.from({ length: many }, (_, k) => ({ params: at.params, actions: at.actions, seed: k + 1 })), (x, so) => { $("#repeat-bar").style.width = `${100 * x}%`; repeats = { ...at, runs: so }; drawRepeat(); });
    if (r?.blocked) warn("repeat", `Can't run: ${r.blocked}`); else if (r) { repeats = { ...at, runs: r, done: true }; drawRepeat(); }
  };
  $("#repeat-csv").onclick = () => save(`${model.slug}-repeats.csv`, toCsv([["random_seed", ...its.columns], ...repeats.runs.map((r) => [r.seed, ...its.cells(r)])]), "text/csv");
  function drawRepeat() {
    $("#repeat-csv").hidden = !repeats?.done; $("#repeat-old").hidden = !repeats?.done || same(repeats);
    if (!repeats) { $("#repeat-chart").innerHTML = ""; $("#repeat-say").textContent = ""; return; }
    const c = ink(), runs = repeats.runs, bins = Array(20).fill(0), W = $("#repeat-chart").clientWidth || 600, H = 210, l = 44, r = 14, b = 40, t = 20;
    for (const x of runs) bins[Math.min(19, Math.floor(its.value(x) * 20))]++;
    const most = Math.max(...bins, 1), w = (W - l - r) / 20, y = (v) => H - b - (v / most) * (H - b - t);
    $("#repeat-chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${its.histogram(runs.length)}">${bins.map((v, k) => (v ? `<rect x="${(l + k * w + 1).toFixed(1)}" y="${y(v).toFixed(1)}" width="${(w - 2).toFixed(1)}" height="${(H - b - y(v)).toFixed(1)}" fill="${its.dullBar(k) ? c.none : c.orange}"><title>${its.bar(v, k)}</title></rect><text x="${l + (k + 0.5) * w}" y="${y(v) - 5}" text-anchor="middle" font-size="10">${v}</text>` : "")).join("")}
      <path d="M${l} ${H - b}H${W - r}" stroke="${c.ink}" stroke-width="1.5"/>${[0, 25, 50, 75, 100].map((p) => `<text x="${l + (p / 100) * (W - l - r)}" y="${H - b + 16}" text-anchor="middle" font-size="10.5">${p}%</text>`).join("")}<text x="${(l + W - r) / 2}" y="${H - 6}" text-anchor="middle" font-size="10.5">${its.axis}</text><text x="${l - 6}" y="${t + 4}" text-anchor="end" font-size="10.5">RUNS</text></svg>`;
    $("#repeat-say").innerHTML = its.saysRepeat(runs);
  }

  // ---- Sweep
  const can = (p) => !p.not_for?.includes(S.params.network) && (!p.only_for || p.only_for.includes(S.params.network)) && !(S.params.network === "upload" && ["n", "z"].includes(p.key));
  const range = its.range;
  const pick = $("#sweep-what"), [from, to] = [$("#sweep-from"), $("#sweep-to")];
  const options = () => { const now = pick.value; pick.innerHTML = model.params.filter(can).map((p) => `<option value="${p.key}">${p.name}</option>`).join(""); if ([...pick.options].some((o) => o.value === now)) pick.value = now; else ends(); };
  const ends = () => { [from.value, to.value] = range[pick.value]; };
  pick.onchange = ends;
  $("#sweep-go").onclick = async () => {
    const at = about(), p = model.params.find((q) => q.key === pick.value), lo = Number(from.value), hi = Number(to.value), points = Number($("#sweep-k").value), each = Number($("#sweep-n").value);
    if (!(hi > lo) || from.value === "" || to.value === "") { warn("sweep", "“From” must be a number below “to”."); return; }
    warn("sweep", "");
    const values = [...new Set(Array.from({ length: points }, (_, k) => { const v = lo + ((hi - lo) * k) / (points - 1); return p.integer ? Math.round(v) : Number(v.toPrecision(3)); }))];
    sweep = null; render();
    const list = values.flatMap((v) => { const params = { ...at.params, [p.key]: v }; return Array.from({ length: each }, (_, k) => ({ params, actions: at.actions, seed: k + 1, value: v })); });
    const r = await batch(list, (x, so) => { $("#sweep-bar").style.width = `${100 * x}%`; sweep = { ...at, p, values, each, window: its.band(S, p.key), runs: so }; drawSweep(); });
    if (r?.blocked) warn("sweep", `Can't run all of that range: ${r.blocked}`); else if (r) { sweep.runs = r; sweep.done = true; drawSweep(); }
  };
  $("#sweep-csv").onclick = () => save(`${model.slug}-sweep-${sweep.p.key}.csv`, toCsv([[sweep.p.key, "random_seed", ...its.columns], ...sweep.runs.map((r) => [r.value, r.seed, ...its.cells(r)])]), "text/csv");
  function drawSweep() {
    $("#sweep-csv").hidden = !sweep?.done;
    const drop = (o) => ({ ...o, [sweep.p.key]: 0 }); $("#sweep-old").hidden = !sweep?.done || same({ params: S.params, actions: sweep.actions }) && JSON.stringify(drop(sweep.params)) === JSON.stringify(drop(S.params));
    if (!sweep) { $("#sweep-chart").innerHTML = ""; $("#sweep-say").textContent = ""; return; }
    const c = ink(), W = $("#sweep-chart").clientWidth || 600, H = 270, l = 50, r = 14, b = 42, t = 14, lo = sweep.values[0], hi = sweep.values.at(-1), x = (v) => l + ((v - lo) / (hi - lo)) * (W - l - r), y = (v) => H - b - v * (H - b - t);
    const by = new Map(); for (const k of sweep.runs) { if (!by.has(k.value)) by.set(k.value, []); by.get(k.value).push((its.sweepValue ?? its.value)(k)); }
    const often = [...by].map(([v, s]) => [v, its.line(s)]), [wa, wb] = sweep.window, a = Math.max(lo, wa ?? lo), z = Math.min(hi, wb ?? hi);
    $("#sweep-chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${its.lines(sweep.p.name, often.map(([v, f]) => `${v}: ${percent(f)}`).join(", "))}">
      ${sweep.window.length && z > a ? `<rect x="${x(a)}" y="${t}" width="${x(z) - x(a)}" height="${H - b - t}" fill="${c.faint}"/>` : ""}${[0, 0.25, 0.5, 0.75, 1].map((v) => `<path d="M${l} ${y(v)}H${W - r}" stroke="${c.deep}"/><text x="${l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10.5">${100 * v}%</text>`).join("")}
      ${sweep.runs.map((k) => `<circle cx="${x(k.value).toFixed(1)}" cy="${y((its.sweepValue ?? its.value)(k)).toFixed(1)}" r="2.6" fill="${c.orange}" fill-opacity=".35"/>`).join("")}
      <path d="${often.map(([v, f], k) => `${k ? "L" : "M"}${x(v).toFixed(1)} ${y(f).toFixed(1)}`).join("")}" fill="none" stroke="${c.ink}" stroke-width="2"/>${often.map(([v, f]) => `<rect x="${x(v) - 3.5}" y="${y(f) - 3.5}" width="7" height="7" fill="${c.paper}" stroke="${c.ink}" stroke-width="1.5"><title>${its.point(sweep.p.name, v, f)}</title></rect>`).join("")}
      <path d="M${l} ${H - b}H${W - r}" stroke="${c.ink}" stroke-width="1.5"/>${Array.from({ length: 6 }, (_, k) => lo + ((hi - lo) * k) / 5).map((v) => `<text x="${x(v)}" y="${H - b + 16}" text-anchor="middle" font-size="10.5">${sweep.p.integer ? count(v) : Number(v.toFixed(2))}</text>`).join("")}<text x="${(l + W - r) / 2}" y="${H - 6}" text-anchor="middle" font-size="10.5">${sweep.p.name.toUpperCase()}</text></svg>`;
    $("#sweep-say").innerHTML = its.saysSweep(sweep, often, by);
  }
  function render() { if (!S.run) return; options(); drawCompare(); drawRepeat(); drawSweep(); }
  new ResizeObserver(() => render()).observe($("#lab"));
  return { render, step: drawCompare, busy: () => !$("#lab .stop").hidden };
}
