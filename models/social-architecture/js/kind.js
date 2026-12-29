// What is particular to Wright's social architecture: its views, actions and wording. The
// shared page (site/js/page.js) asks for these by name; see the list at the top of that file.
import { ink, count, percent, plural } from "../../../js/draw.js";
import { one } from "../../../js/engine.js";
import { toCsv } from "../../../js/share.js";
import { createFirms } from "./view-firms.js";
import { createActors } from "./view-actors.js";
import { createLoops } from "./view-loops.js";
import { state, giniOf, share } from "./state.js";

const flat = (x) => [x ?? []].flat();
const mean = (a) => a.reduce((p, q) => p + q, 0) / a.length;
const flows = ["workers", "capitalists", "unemployed", "pool", "revenue", "wages", "closed", "hired", "fired"];
const className = ["", "unemployed", "worker", "capitalist"];

// Add newly arrived months to a run.
function add(run, part) {
  const n = run.n, money = flat(part.money), employer = flat(part.employer);
  for (let k = 0; k < money.length / n; k++) { run.money.push(money.slice(k * n, (k + 1) * n)); run.employer.push(employer.slice(k * n, (k + 1) * n)); }
  for (const f of flows) run.series[f].push(...flat(part[f]));
  run.last = run.money.length - 1;
  return run;
}

const wageShare = (run, s) => { const from = Math.max(1, s - 11); let w = 0, r = 0; for (let t = from; t <= s; t++) { w += run.series.wages[t]; r += run.series.revenue[t]; } return r ? w / r : null; };

function headline(S) {
  const r = S.run, s = S.step, now = state(r, s), end = s === r.total, bosses = r.series.capitalists[s], held = share(now, 3);
  const none = s > 0 && r.series.workers[s] === 0;
  const say = s === 0 ? "Everyone has the same money, and nobody has a job. Press play."
    : none ? "Nobody has hired anyone."
    : `${plural(bosses, "capitalists")} ${bosses === 1 ? "employs" : "employ"} ${plural(r.series.workers[s], "workers")}.`;
  const sub = s === 0 ? `${count(r.n)} actors with ${count(r.money[0][0])} coins each.`
    : none ? "The average wage is more than anyone has to spare, or the last firm has closed."
    : `${count(r.series.unemployed[s])} have no job. The capitalists, ${percent(bosses / r.n)} of actors, hold ${percent(held)} of everyone's money${end ? ` after ${plural(r.total / 12, "years")}` : ""}.`;
  return { number: percent(held), dull: none, say, sub };
}

const actionOut = (a) => (a.do === "close_firm" ? "close" : a.do === "share_out" ? "share" : `wealth:${a.to.by_wealth ? "on" : "off"}`);
const actionIn = (what, x) => (what === "close" ? { do: "close_firm" } : what === "share" ? { do: "share_out" } : what === "wealth" && (x === "on" || x === "off") ? { do: "change", to: { by_wealth: x === "on" } } : null);
const actionText = (a) => (a.do === "close_firm" ? "Largest firm closed" : a.do === "share_out" ? "All money shared out equally" : `Hiring ${a.to.by_wealth ? "favours wealth again" : "no longer favours wealth"}`);

export default function ({ model }) {
  const settingsText = (S) => { const p = S.params; return `${count(p.n)} actors, ${count(p.money)} coins each, wages ${count(p.wage_low)} to ${count(p.wage_high)}${p.spend !== 1 ? `, spending at most ${Math.round(100 * p.spend)}% at once` : ""}, ${plural(p.years, "years")}, random seed ${S.seed}${S.actions.length ? `, ${plural(S.actions.length, "interventions")}` : ""}`; };
  return {
    authors: "Wright", tick: "month", Tick: "Month",
    warmUp: "invisible(page_run(list(n = 50, years = 1), 1, list()))",
    views: { network: createFirms, agents: createActors, loops: createLoops },
    loop: "by_wealth",
    code: ["rules.R"],
    changed: (S) => Boolean(S.actions.length || S.params.spend !== 1),
    kept: (s) => add({ n: one(s.n), total: one(s.months), last: 0, money: [], employer: [], series: Object.fromEntries(flows.map((f) => [f, []])), states: new Map() }, s),
    async more(ask, run) { const part = await ask("page_more"); add(run, part); },
    acts: [
      { id: "close", name: () => "Close the largest firm", make: () => ({ do: "close_firm" }) },
      { id: "share", name: () => "Share out all money equally", make: () => ({ do: "share_out" }) }],
    actionText, actionOut, actionIn,
    range: "Range in the literature", noRule: "Wright has no such limit, so this starts at 1.", outside: "Outside the range in the literature",
    notHere: "This limit is not in Wright's paper. Borba and colleagues (2026) added it.",
    person: {
      ask: "Click any actor in the network or agents view, or type a number.",
      kept: (p) => Object.fromEntries(Object.entries(p).map(([k, x]) => [k, k === "months" ? flat(x) : one(x)])),
      html(p, S) {
        const lines = [`<b>Actor ${count(p.id)}</b> is ${p.class === 1 ? "unemployed" : `a ${className[p.class]}`} with <b>${plural(p.money, "coins")}</b>${S.step ? `, and has been ${p.class === 1 ? "unemployed" : `a ${className[p.class]}`} since month ${p.since}` : ""}.`];
        if (p.class === 2) lines.push(`Their employer is <button class="nb on" data-v="${p.employer}" aria-label="Actor ${p.employer}, a capitalist">${p.employer}</button>`);
        if (p.class === 3) lines.push(`Their firm has ${plural(p.workers, "workers")}.`);
        if (S.step) lines.push(`In ${plural(S.step, "months")} they changed class ${plural(p.spells, "times")}: ${p.months.map((m, k) => (m ? `${plural(m, "months")} ${["unemployed", "as a worker", "as a capitalist"][k]}` : "")).filter(Boolean).join(", ")}. The most they held at the end of a month was ${plural(p.best, "coins")}.`);
        return lines.map((x) => `<p>${x}</p>`).join("");
      } },
    headline,
    facts(S) {
      const r = S.run, s = S.step, now = state(r, s), q = r.series, firms = q.capitalists[s], paid = wageShare(r, s), largest = now.staff.reduce((a, b) => Math.max(a, b), 0);
      return [["Average firm", firms ? (q.workers[s] / firms).toFixed(1) : "0", "workers for each capitalist"], ["Largest firm", count(largest), "workers under one owner"],
        ["Firms closed", count(q.closed[s]), "in this month: every worker was fired"], ["Hired and fired", `${count(q.hired[s])} / ${count(q.fired[s])}`, "in this month"],
        ["Wage share", paid === null ? "…" : percent(paid), "wages as a share of all revenue, over the last 12 months"], ["Gini coefficient", giniOf(r.money[s]).toFixed(2), "inequality of money: 0 is equal, near 1 is one person with everything"],
        ["Market pool", count(q.pool[s]), "coins spent but not yet earned by a firm"]].map(([a, b, c]) => `<dt>${a}<span>${c}</span></dt><dd>${b}</dd>`).join("");
    },
    drawn: (S) => `All ${count(S.run.n)} actors drawn`,
    settingsText,
    stepsCsv: (S) => toCsv([["month", ...flows], ...S.run.money.map((_, t) => [t, ...flows.map((f) => S.run.series[f][t])])]),
    agentsCsv: (S) => { const now = state(S.run, S.step); return toCsv([["month", "actor", "class", "money", "employer", "workers"], ...S.run.money[S.step].map((m, k) => [S.step, k + 1, className[now.kind[k]], m, S.run.employer[S.step][k] || "", now.staff[k]])]); },
    pictureLine: (S) => { const q = S.run.series, s = S.step; return `${count(q.workers[s])} workers, ${count(q.capitalists[s])} capitalists, ${count(q.unemployed[s])} unemployed.`; },
    script: { series: (S) => S.run.series.workers, r: "result$series$workers", what: "The number of workers at the end of each month", print: "utils::tail(result$series, 12)",
      plot: '0:result$months, result$series$workers, type = "l", xlab = "Month", ylab = "Workers"' },
    lab: {
      size: () => 1,
      row: (r, q) => Object.fromEntries(["workers", "capitalists", "unemployed", "wage_share", "gini", "largest"].map((k) => [k, flat(r[k])[q]])),
      columns: ["workers", "capitalists", "unemployed", "wage_share", "gini", "largest_firm"], cells: (r) => [r.workers, r.capitalists, r.unemployed, r.wage_share, r.gini, r.largest],
      value: (r) => r.largest, sweepValue: (r) => r.gini,
      mini: createFirms, draw: (view, run, step) => view.draw({ run, step, person: null }, false),
      caption: (run, step) => `month ${step}, ${count(run.series.capitalists[step])} capitalists, ${count(run.series.unemployed[step])} unemployed`,
      curve: (run) => run.series.workers.map((v) => v / run.n), curveName: "WORKERS, SHARE OF ACTORS", curves: () => "Workers as a share of all actors, month by month, for both runs.", clock: "MONTH",
      results: (a, b) => { const end = (r, f) => { const from = Math.floor(r.last / 2) + 1; return percent(mean(r.series[f].slice(from)) / r.n); }; return [["Workers, second half", end(a, "workers"), end(b, "workers")], ["Capitalists, second half", end(a, "capitalists"), end(b, "capitalists")], ["Unemployed, second half", end(a, "unemployed"), end(b, "unemployed")], ["Gini at the end", giniOf(a.money[a.last]).toFixed(2), giniOf(b.money[b.last]).toFixed(2)]]; },
      axis: "LARGEST FIRM AT THE END (SHARE OF ALL ACTORS)", histogram: (n) => `Histogram of the largest firm at the end, over ${n} runs.`, bar: (v, k) => `${5 * k}–${5 * k + 5}% of all actors: ${plural(v, "runs")}`, dullBar: () => false,
      saysRepeat(runs) {
        const span = (k) => { const x = runs.map((r) => r[k]); return `${percent(mean(x))} (${percent(Math.min(...x))} to ${percent(Math.max(...x))})`; }, big = runs.map((r) => r.largest);
        return `<b>The classes barely differ between runs; the largest firm does.</b> Averages over the second half of each run, with the lowest and highest: workers ${span("workers")}, capitalists ${span("capitalists")}, unemployed ${span("unemployed")}. The largest firm at the end employed from ${percent(Math.min(...big))} to ${percent(Math.max(...big))} of all actors.`;
      },
      range: { money: [60, 300], wage_low: [0, 90], wage_high: [90, 190], n: [100, 1000], years: [1, 5], spend: [0.25, 1] },
      band: () => [], line: mean, point: (name, v, f) => `${name} ${v}: average Gini ${f.toFixed(2)}`, lines: (name, list) => `Inequality of money (Gini, as a percentage) by ${name}: ${list}.`,
      saysSweep(sweep, often) {
        const low = often[0], high = often.at(-1);
        return `<b>Inequality of money at the end (Gini coefficient, shown as a percentage). Line: average. Dots: single runs.</b> ${sweep.done ? `It goes from ${low[1].toFixed(2)} at ${low[0]} to ${high[1].toFixed(2)} at ${high[0]}.` : ""}`;
      } },
    figures: { boxes: ["#fig-classes", "#fig-sizes"], draw(data, S, axis) { classFigure(data, axis); sizeFigure(data, axis); } },
  };
}

// ---- The replication figures
function classFigure(data, axis) {
  const box = document.querySelector("#fig-classes"), W = box.clientWidth, H = 300, l = 116, r = 14, t = 10, b = 40, c = ink(), rows = [["Workers", "workers", 71.2], ["Capitalists", "capitalists", 12.3], ["Unemployed", "unemployed", 16.6]];
  const x = (v) => l + (v / 80) * (W - l - r), y = (k) => t + (k + 0.5) * ((H - t - b) / 3);
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${rows.map(([n, k, his]) => `${n}: Wright ${his}%, here ${data.shares[k][0]} to ${data.shares[k][1]}%`).join("; ")}.">
    ${[0, 20, 40, 60, 80].map((v) => `<path d="M${x(v)} ${t}V${H - b}" stroke="${c.deep}"/><text x="${x(v)}" y="${H - b + 16}" text-anchor="middle" font-size="10.5">${v}%</text>`).join("")}<text x="${(l + W - r) / 2}" y="${H - 5}" text-anchor="middle" font-size="10.5">SHARE OF ACTORS</text>
    ${rows.map(([n, k, his], q) => `<text x="${l - 10}" y="${y(q) + 4}" text-anchor="end" font-size="11">${n.toUpperCase()}</text>${data.shares[k].slice(2).map((v, i) => `<circle cx="${x(v).toFixed(1)}" cy="${(y(q) + ((i * 7) % 23) - 11).toFixed(1)}" r="2" fill="${c.orange}" fill-opacity=".5"/>`).join("")}<path d="M${x(his)} ${y(q) - 22}V${y(q) + 22}" stroke="${c.ink}" stroke-width="2.5"/>
    <circle cx="${x(data.other[k])}" cy="${y(q)}" r="5.5" fill="${c.paper}" stroke="${c.ink}" stroke-width="1.6"/>`).join("")}</svg>`;
}
function sizeFigure(data, axis) {
  const box = document.querySelector("#fig-sizes"), W = box.clientWidth, H = 300, l = 50, r = 12, t = 10, b = 40, c = ink(), lg = Math.log10;
  const x = (v) => l + (lg(v) / 3) * (W - l - r), y = (v) => H - b - ((lg(v) + 1) / 5.2) * (H - b - t);
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Firm sizes over 15 years, on logarithmic scales. This model and Wright's points fall together.">${axis(W, H, l, r, t, b, x, y, [1, 10, 100, 1000].map((v) => [v, count(v)]), [1, 10, 100, 1000, 10000].map((v) => [v, count(v)]), "WORKERS IN THE FIRM (HOW OFTEN, UPWARDS)", c)}
    ${data.his.map(([v, f]) => `<circle cx="${x(v).toFixed(1)}" cy="${y(f).toFixed(1)}" r="4" fill="none" stroke="${c.ink}" stroke-width="1.1"/>`).join("")}${data.sizes.map(([v, f]) => `<circle cx="${x(v).toFixed(1)}" cy="${y(f).toFixed(1)}" r="2.1" fill="${c.orange}"/>`).join("")}</svg>`;
}
