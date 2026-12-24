// Experiments: compare two runs, repeat one setting over many random seeds, or sweep a
// parameter. Results stay labelled with the settings that produced them.
import { ink, count, percent, plural } from "./draw.js";
import { createNetwork } from "./view-network.js";
import { save, toCsv, settingsText } from "./share.js";
import { one } from "./engine.js";

const $ = (s, from = document) => from.querySelector(s), $$ = (s, from = document) => [...from.querySelectorAll(s)];
const flat = (x) => [x ?? []].flat();
const mean = (a) => a.reduce((p, q) => p + q, 0) / a.length;
// Wilson's 95% interval for a share: sensible even near 0% and 100%.
export function wilson(k, n) { const z = 1.96, p = k / n, m = 1 + (z * z) / n, a = (p + (z * z) / (2 * n)) / m, b = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / m; return [Math.max(0, a - b), Math.min(1, a + b)]; }

export function createLab({ model, S, ask, describe }) {
  let job = 0, pinned = null, repeats = null, sweep = null;
  const global = model.global, about = () => ({ params: { ...S.params }, actions: [...S.actions], text: settingsText(model, S) });
  const same = (x) => JSON.stringify([x.params, x.actions]) === JSON.stringify([S.params, S.actions]);

  const warn = (which, text) => { const n = $(`#${which}-warn`); n.textContent = text; n.hidden = !text; };

  // ---- Tabs
  $$("#lab .labtabs button").forEach((b) => (b.onclick = () => { $$("#lab .labtabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b))); $$("#lab .pane").forEach((p) => (p.hidden = p.dataset.pane !== b.dataset.pane)); render(); }));

  // ---- Many runs, a few at a time, so the page stays alive and can be stopped
  async function batch(list, tick) {
    const mine = ++job, out = [];
    $$("#lab .go").forEach((b) => (b.disabled = true)); $$("#lab .stop").forEach((b) => (b.hidden = false));
    try {
      const size = Math.max(1, Math.min(8, Math.round(20000 / Math.max(S.run.n, 500))));
      for (let k = 0; k < list.length; ) {
        const group = [list[k]]; while (group.length < size && k + group.length < list.length && list[k + group.length].params === list[k].params) group.push(list[k + group.length]);
        const r = await ask("page_batch", group[0].params, group.map((g) => g.seed), group[0].actions);
        if (mine !== job) return null;
        if (r.blocked) return { blocked: Object.values(r.blocked).map(one)[0] };
        const [share, steps, adopters] = [flat(r.share), flat(r.steps), flat(r.adopters)];
        group.forEach((g, q) => out.push({ ...g, share: share[q], steps: steps[q], adopters: adopters[q] }));
        k += group.length; tick(k / list.length, out);
      }
      return out;
    } finally { if (mine === job) { $$("#lab .go").forEach((b) => (b.disabled = false)); $$("#lab .stop").forEach((b) => (b.hidden = true)); } }
  }
  const stop = () => { job++; $$("#lab .go").forEach((b) => (b.disabled = false)); $$("#lab .stop").forEach((b) => (b.hidden = true)); $$("#lab .bar i").forEach((i) => (i.style.width = 0)); };
  $$("#lab .stop").forEach((b) => (b.onclick = stop));

  // ---- Compare
  const small = [createNetwork($("#net-a")), createNetwork($("#net-b"))];
  $("#pin").onclick = () => { pinned = { ...about(), seed: S.seed, run: S.run }; render(); };
  function drawCompare() {
    $("#compare-body").hidden = !pinned; $("#compare-hint").hidden = Boolean(pinned);
    if (!pinned || !S.run) return;
    const c = ink(), a = pinned.run, b = S.run, T = Math.max(a.size.length, b.size.length) - 1 || 1, t = S.step, W = $("#compare-chart").clientWidth || 600, H = 190;
    // One clock for both; once the live run has finished, show how the pinned one ended too.
    const step = (r) => (t >= b.size.length - 1 ? r.size.length - 1 : Math.min(t, r.size.length - 1));
    for (const [id, r, name] of [["#cap-a", a, "A, pinned"], ["#cap-b", b, "B, live"]]) $(id).textContent = `${name}: step ${step(r)}, ${percent(r.size[step(r)] / r.people[step(r)])} adopted`;
    small[0].draw({ run: a, step: step(a), person: null, groups: null }, false); small[1].draw({ run: b, step: step(b), person: null, groups: null }, false);
    const x = (s) => 44 + (s / T) * (W - 60), y = (v) => H - 26 - v * (H - 44);
    const line = (r) => { const jump = Math.max(1, Math.floor(r.size.length / 400)); let d = ""; r.size.forEach((v, s) => { if (s % jump === 0 || s === r.size.length - 1) d += `${d ? "L" : "M"}${x(s).toFixed(1)} ${y(v / r.people[s]).toFixed(1)}`; }); return `${d}L${x(T)} ${y(r.size.at(-1) / r.people.at(-1)).toFixed(1)}`; };
    $("#compare-chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Adoption curves. A ends at ${percent(a.share)}, B at ${percent(b.share)}."><path d="M44 18V${H - 26}H${W - 16}" fill="none" stroke="${c.ink}" stroke-width="1.5"/>
      <text x="38" y="22" text-anchor="end" font-size="10.5">100%</text><text x="38" y="${H - 25}" text-anchor="end" font-size="10.5">0%</text><text x="44" y="${H - 9}" font-size="10.5">STEP 0</text><text x="${W - 16}" y="${H - 9}" text-anchor="end" font-size="10.5">${T}</text>
      <path d="${line(a)}" fill="none" stroke="${c.ink}" stroke-width="2" stroke-dasharray="6 4"/><path d="${line(b)}" fill="none" stroke="${c.orange}" stroke-width="3"/></svg>`;
    const rows = [["Settings", "A (pinned)", "B (live)"]];
    for (const p of model.params) if (pinned.params[p.key] !== S.params[p.key]) rows.push([p.name, pinned.params[p.key], S.params[p.key]]);
    if (pinned.params.network !== S.params.network) rows.push(["Network", pinned.params.network.replace("_", " "), S.params.network.replace("_", " ")]);
    if (pinned.seed !== S.seed) rows.push(["Random seed", pinned.seed, S.seed]);
    if (JSON.stringify(pinned.actions) !== JSON.stringify(S.actions)) rows.push(["Interventions", describe(pinned.actions), describe(S.actions)]);
    if (rows.length === 1) rows.push(["Nothing differs yet", "change a setting", "to make B different"]);
    rows.push(["Final adoption", percent(a.share), percent(b.share)], ["Steps to finish", a.size.length - 1, b.size.length - 1]);
    $("#compare-table").innerHTML = rows.map((r, k) => `<tr>${r.map((v, q) => (k === 0 || q === 0 ? `<th scope="${k === 0 ? "col" : "row"}">${v}</th>` : `<td>${v}</td>`)).join("")}</tr>`).join("");
  }

  // ---- Repeat
  $("#repeat-go").onclick = async () => {
    const at = about(), many = Number($("#repeat-n").value); repeats = null; warn("repeat", ""); render();
    const r = await batch(Array.from({ length: many }, (_, k) => ({ params: at.params, actions: at.actions, seed: k + 1 })), (x, so) => { $("#repeat-bar").style.width = `${100 * x}%`; repeats = { ...at, runs: so }; drawRepeat(); });
    if (r?.blocked) warn("repeat", `Can't run: ${r.blocked}`); else if (r) { repeats = { ...at, runs: r, done: true }; drawRepeat(); }
  };
  $("#repeat-csv").onclick = () => save(`${model.slug}-repeats.csv`, toCsv([["random_seed", "final_share", "adopters", "steps"], ...repeats.runs.map((r) => [r.seed, r.share, r.adopters, r.steps])]), "text/csv");
  function drawRepeat() {
    $("#repeat-csv").hidden = !repeats?.done; $("#repeat-old").hidden = !repeats?.done || same(repeats);
    if (!repeats) { $("#repeat-chart").innerHTML = ""; $("#repeat-say").textContent = ""; return; }
    const c = ink(), runs = repeats.runs, bins = Array(20).fill(0), W = $("#repeat-chart").clientWidth || 600, H = 210, l = 44, r = 14, b = 40, t = 20;
    for (const x of runs) bins[Math.min(19, Math.floor(x.share * 20))]++;
    const most = Math.max(...bins, 1), w = (W - l - r) / 20, y = (v) => H - b - (v / most) * (H - b - t);
    $("#repeat-chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Histogram of final adoption over ${runs.length} runs.">${bins.map((v, k) => (v ? `<rect x="${(l + k * w + 1).toFixed(1)}" y="${y(v).toFixed(1)}" width="${(w - 2).toFixed(1)}" height="${(H - b - y(v)).toFixed(1)}" fill="${k === 0 ? c.none : c.orange}"><title>${5 * k}–${5 * k + 5}% adoption: ${plural(v, "runs")}</title></rect><text x="${l + (k + 0.5) * w}" y="${y(v) - 5}" text-anchor="middle" font-size="10">${v}</text>` : "")).join("")}
      <path d="M${l} ${H - b}H${W - r}" stroke="${c.ink}" stroke-width="1.5"/>${[0, 25, 50, 75, 100].map((p) => `<text x="${l + (p / 100) * (W - l - r)}" y="${H - b + 16}" text-anchor="middle" font-size="10.5">${p}%</text>`).join("")}<text x="${(l + W - r) / 2}" y="${H - 6}" text-anchor="middle" font-size="10.5">FINAL ADOPTION (SHARE OF POPULATION)</text><text x="${l - 6}" y="${t + 4}" text-anchor="end" font-size="10.5">RUNS</text></svg>`;
    const big = runs.filter((x) => x.share > global), rest = runs.filter((x) => x.share <= global), [lo, hi] = wilson(big.length, runs.length);
    $("#repeat-say").innerHTML = `<b>${count(big.length)} of ${count(runs.length)} runs went global: ${percent(big.length / runs.length)}</b> (95% confidence interval ${percent(lo)} to ${percent(hi)}). ${big.length ? `Those reached ${percent(mean(big.map((x) => x.share)))} of the population on average, in ${mean(big.map((x) => x.steps)).toFixed(1)} steps. ` : ""}${rest.length ? `The other ${count(rest.length)} died out with at most ${plural(Math.max(...rest.map((x) => x.adopters)), "adopters")}.` : ""}`;
  }

  // ---- Sweep
  const can = (p) => !p.not_for?.includes(S.params.network) && (!p.only_for || p.only_for.includes(S.params.network)) && !(S.params.network === "upload" && ["n", "z"].includes(p.key));
  const range = { z: [0.5, 8], phi: [0.05, 0.35], n: [500, 10000], sigma: [0, 0.2], seeds: [1, 60], delay: [0, 10], moved: [0, 1] };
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
    const r = await batch(list, (x, so) => { $("#sweep-bar").style.width = `${100 * x}%`; sweep = { ...at, p, values, each, window: at.params.network === "random" && p.key === "z" ? S.run.window : [], runs: so }; drawSweep(); });
    if (r?.blocked) warn("sweep", `Can't run all of that range: ${r.blocked}`); else if (r) { sweep.runs = r; sweep.done = true; drawSweep(); }
  };
  $("#sweep-csv").onclick = () => save(`${model.slug}-sweep-${sweep.p.key}.csv`, toCsv([[sweep.p.key, "random_seed", "final_share", "adopters", "steps"], ...sweep.runs.map((r) => [r.value, r.seed, r.share, r.adopters, r.steps])]), "text/csv");
  function drawSweep() {
    $("#sweep-csv").hidden = !sweep?.done;
    const drop = (o) => ({ ...o, [sweep.p.key]: 0 }); $("#sweep-old").hidden = !sweep?.done || same({ params: S.params, actions: sweep.actions }) && JSON.stringify(drop(sweep.params)) === JSON.stringify(drop(S.params));
    if (!sweep) { $("#sweep-chart").innerHTML = ""; $("#sweep-say").textContent = ""; return; }
    const c = ink(), W = $("#sweep-chart").clientWidth || 600, H = 270, l = 50, r = 14, b = 42, t = 14, lo = sweep.values[0], hi = sweep.values.at(-1), x = (v) => l + ((v - lo) / (hi - lo)) * (W - l - r), y = (v) => H - b - v * (H - b - t);
    const by = new Map(); for (const k of sweep.runs) { if (!by.has(k.value)) by.set(k.value, []); by.get(k.value).push(k.share); }
    const often = [...by].map(([v, s]) => [v, s.filter((q) => q > global).length / s.length]), [wa, wb] = sweep.window, a = Math.max(lo, wa ?? lo), z = Math.min(hi, wb ?? hi);
    $("#sweep-chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Share of runs that go global, by ${sweep.p.name}: ${often.map(([v, f]) => `${v}: ${percent(f)}`).join(", ")}.">
      ${sweep.window.length && z > a ? `<rect x="${x(a)}" y="${t}" width="${x(z) - x(a)}" height="${H - b - t}" fill="${c.faint}"/>` : ""}${[0, 0.25, 0.5, 0.75, 1].map((v) => `<path d="M${l} ${y(v)}H${W - r}" stroke="${c.deep}"/><text x="${l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10.5">${100 * v}%</text>`).join("")}
      ${sweep.runs.map((k) => `<circle cx="${x(k.value).toFixed(1)}" cy="${y(k.share).toFixed(1)}" r="2.6" fill="${c.orange}" fill-opacity=".35"/>`).join("")}
      <path d="${often.map(([v, f], k) => `${k ? "L" : "M"}${x(v).toFixed(1)} ${y(f).toFixed(1)}`).join("")}" fill="none" stroke="${c.ink}" stroke-width="2"/>${often.map(([v, f]) => `<rect x="${x(v) - 3.5}" y="${y(f) - 3.5}" width="7" height="7" fill="${c.paper}" stroke="${c.ink}" stroke-width="1.5"><title>${sweep.p.name} ${v}: ${percent(f)} of runs go global</title></rect>`).join("")}
      <path d="M${l} ${H - b}H${W - r}" stroke="${c.ink}" stroke-width="1.5"/>${Array.from({ length: 6 }, (_, k) => lo + ((hi - lo) * k) / 5).map((v) => `<text x="${x(v)}" y="${H - b + 16}" text-anchor="middle" font-size="10.5">${sweep.p.integer ? count(v) : Number(v.toFixed(2))}</text>`).join("")}<text x="${(l + W - r) / 2}" y="${H - 6}" text-anchor="middle" font-size="10.5">${sweep.p.name.toUpperCase()}</text></svg>`;
    const top = often.reduce((p, q) => (q[1] > p[1] ? q : p));
    $("#sweep-say").innerHTML = `<b>Line: how often a cascade goes global. Dots: final adoption in each run.</b> ${sweep.window.length ? `The shaded band is Watts's theoretical cascade window, ${wa.toFixed(2)} to ${wb.toFixed(2)}. ` : ""}${sweep.done ? (top[1] ? `Global cascades are most frequent at ${sweep.p.name.toLowerCase()} ${top[0]} (${Math.round(top[1] * by.get(top[0]).length)} of ${by.get(top[0]).length} runs).` : "No run went global anywhere in this range.") : ""}`;
  }
  function render() { if (!S.run) return; options(); drawCompare(); drawRepeat(); drawSweep(); }
  new ResizeObserver(() => render()).observe($("#lab"));
  return { render, step: drawCompare, busy: () => !$("#lab .stop").hidden };
}
