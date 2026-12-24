// One model page. Everything on screen is drawn from one state, S. The views read it and
// never talk to each other, so they cannot disagree.
import { startEngine, one } from "./engine.js";
import { count, percent, plural } from "./draw.js";
import { createNetwork } from "./view-network.js";
import { createLoops } from "./view-loops.js";
import { createAgents } from "./view-agents.js";
import { createLab } from "./lab.js";
import { createWords } from "./words.js";
import { toLink, fromLink, readTies, save, stepsCsv, agentsCsv, script, picture } from "./share.js";

const model = JSON.parse(document.getElementById("model").textContent);
const base = new URL(document.documentElement.dataset.base, location.href);
const $ = (s, from = document) => from.querySelector(s), $$ = (s, from = document) => [...from.querySelectorAll(s)];
const el = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; };
const safe = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const still = matchMedia("(prefers-reduced-motion: reduce)");
const start = () => ({ ...Object.fromEntries(model.params.map((p) => [p.key, p.value])), network: model.networks[0].key });

const S = { params: start(), seed: 1, actions: [], run: null, step: 0, playing: false, played: false, main: model.lead, person: null, groups: null, measures: null, reasons: {}, busy: false, file: null, mine: [] };
const linked = fromLink(model, start(), location.hash);
let expected = null;                      // a link that needs a file we don't have yet
if (linked) { if (linked.params.network === "upload") expected = linked; else Object.assign(S, { params: linked.params, seed: linked.seed, actions: linked.actions }); }
window.cabinet = S;                       // for the tests, and for the curious
let engine = null, lab = null, words = null;

// ---- Asking R -----------------------------------------------------------------
let wanted = null, asking = false;
const kept = (s) => ({ ...s, stopped: one(s.stopped), n: one(s.n), share: one(s.share), average: one(s.average), first: [s.first].flat(), window: [s.window ?? []].flat(), size: [s.size].flat(), people: [s.people].flat(), drawn: [s.drawn].flat(),
  shapes: s.shapes.map((x) => ({ step: one(x.step), i: x.i ?? [], j: x.j ?? [] })) });

async function rerun(then = {}) {
  wanted = then;
  if (asking || !engine) return;
  asking = true;
  const slow = setTimeout(() => { S.busy = true; render(); }, 250);
  while (wanted) {
    const goal = wanted; wanted = null;
    const answer = await engine.ask("page_run", S.params, S.seed, S.actions);
    if (wanted) continue;
    if (answer.blocked) {
      S.reasons = Object.fromEntries(Object.entries(answer.blocked).map(([k, v]) => [k, one(v)]));
      if (!S.run) { notice(`This link asks for something the model can't run: ${Object.values(S.reasons)[0]} Showing Watts's settings instead.`); Object.assign(S, { params: start(), seed: 1, actions: [], reasons: {} }); wanted = {}; continue; }
      if (S.reasons.actions) S.actions.pop(); break;
    }
    S.reasons = {}; S.run = kept(answer); S.groups = null; S.measures = null;
    const p = S.params;                              // plain Watts runs are marked on the replication figure
    if (p.network === "random" && !p.sigma && !p.delay && p.seeds === 1 && !S.actions.length) S.mine = [...S.mine.slice(-199), { phi: p.phi, z: p.z, global: S.run.share > model.global }];
    if (S.person > S.run.n) S.person = null;
    const last = S.run.size.length - 1;
    S.step = Math.min(goal.step ?? (S.played ? last : 0), last);
    if (S.step === last) S.run.seen = true;          // how it ends stays hidden until it has been played
    if (goal.play) play(); else S.playing = false;
  }
  clearTimeout(slow); S.busy = false; asking = false;
  if (S.run && !Object.keys(S.reasons).length) history.replaceState(null, "", location.pathname + location.search + (expected ? location.hash : toLink(model, start(), S)));
  render(); lab?.render(); words?.render(); askPerson(); askMeasures();
}
function notice(text, button, act) {
  const n = $("#notice"); n.hidden = !text; n.textContent = text ? `${text} ` : "";
  if (button) { const b = el(`<button>${safe(button)}</button>`); b.onclick = act; n.append(b); }
}

let measuring = 0;
function askMeasures() {
  const mine = ++measuring;
  setTimeout(async () => {
    if (mine !== measuring || asking || S.playing || lab?.busy()) { if (mine === measuring) askMeasures(); return; }
    const at = S.step, run = S.run, m = await engine.ask("page_measures", at);
    if (mine === measuring && run === S.run) { S.measures = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, one(v)])); renderSide(); }
  }, 450);
}
let answered = null;
async function askPerson() {
  if (!S.person || !S.run) { answered = null; return renderPerson(); }
  const v = S.person, at = S.step, p = await engine.ask("page_person", v, at);
  if (v === S.person) { answered = Object.fromEntries(Object.entries(p).map(([k, x]) => [k, k.startsWith("neighbours") ? [x ?? []].flat() : one(x)])); renderPerson(); }
}

// ---- Moving through a run -------------------------------------------------------
let timer = 0;
const last = () => (S.run ? S.run.size.length - 1 : 0);
function go(step) { S.step = Math.max(0, Math.min(step, last())); if (S.step === last()) S.run.seen = true; if (S.step === last()) S.playing = false; render(); lab?.step(); if (S.person && !S.playing) askPerson(); }
function play() {
  if (!S.run) return;
  S.played = true;
  if (S.step >= last()) S.step = 0;
  if (still.matches) return go(last());
  S.playing = last() > 0; clearTimeout(timer);
  const pace = Math.min(560, 12000 / last()), jump = pace < 16 ? Math.ceil(16 / pace) : 1;
  const tick = () => { if (!S.playing) return; go(S.step + jump); if (S.playing) timer = setTimeout(tick, Math.max(pace, 16)); else if (S.person) askPerson(); };
  render(); timer = setTimeout(tick, Math.min(pace, 300));
}
function pause() { S.playing = false; clearTimeout(timer); render(); askPerson(); }

// Actions happen as the next step begins, so nothing already seen changes. Acting after
// stepping back starts a new branch: later actions are dropped.
function act(action, step = S.step + 1) {
  pauseQuietly();
  S.actions = [...S.actions.filter((a) => a.step <= step), { step, ...action }];
  S.played = true;
  rerun({ step: step - 1, play: true });
}
const pauseQuietly = () => { S.playing = false; clearTimeout(timer); };
const looped = () => S.actions.filter((a) => a.do === "change" && a.step <= S.step + 1).reduce((_, a) => a.to.reinforcing, true);
function switchLoop(onNow) {
  const whole = S.step === 0 || S.step === last();       // from the start, unless paused part-way
  if (whole) { S.actions = onNow ? S.actions.filter((a) => a.do !== "change") : [...S.actions.filter((a) => a.do !== "change")]; if (!onNow) S.actions.unshift({ step: 1, do: "change", to: { reinforcing: false } }); S.played = true; pauseQuietly(); rerun({ step: 0, play: true }); }
  else act({ do: "change", to: { reinforcing: onNow } });
}
const actionText = (a) => ({ shock: () => `Shock: ${plural(a.people, "people")} made to adopt`, remove_hub: () => "Largest hub removed", move_ties: () => `${Math.round(a.share * 100)}% of ties rewired`, change: () => `Reinforcing loop ${a.to.reinforcing ? "back on" : "off"}` })[a.do]();

// ---- Views ------------------------------------------------------------------------
const make = { network: createNetwork, agents: createAgents, loops: (b) => createLoops(b, { onSwitch: switchLoop }) };
const views = Object.fromEntries($$(".view").map((box) => [box.dataset.view, { box, ...make[box.dataset.view]($(".body", box)) }]));
function enlarge(name) { if (S.main === name) return; S.main = name; render(); }
for (const [name, v] of Object.entries(views)) {
  v.box.addEventListener("click", (e) => {
    if (S.main !== name) return enlarge(name);
    if (e.target !== v.canvas) return;
    const at = v.canvas.getBoundingClientRect(), who = v.pick(e.clientX - at.left, e.clientY - at.top);
    if (who) choose(who);
  });
  $(".enlarge", v.box).onclick = (e) => { e.stopPropagation(); enlarge(name); $(".body", v.box).focus?.(); };
}
$$(".tabs button").forEach((b) => (b.onclick = () => enlarge(b.dataset.view)));
function choose(v) { S.person = v; renderViews(); askPerson(); }
new ResizeObserver(() => renderViews()).observe($(".stage"));

// ---- Settings -----------------------------------------------------------------------
const digits = (p) => (p.integer ? 0 : (String(p.slider[2]).split(".")[1] ?? "").length);
const number = (p, v) => (p.integer ? count(v) : String(v));
function setting(p) {
  const [lo, hi, by] = p.slider, at = (v) => `${(100 * (v - lo)) / (hi - lo)}%`, lit = p.literature && p.literature[0] !== p.literature[1] ? p.literature : null;
  const box = el(`<div class="param" data-key="${p.key}"><div class="top"><label class="name" for="num-${p.key}">${safe(p.name)}<em>${safe(p.symbol)}</em></label><input id="num-${p.key}" type="number" step="${by}" inputmode="decimal" aria-describedby="hint-${p.key}"></div>
    <div class="track">${lit ? `<span class="lit" style="left:${at(Math.max(lit[0], lo))};width:calc(${at(Math.min(lit[1], hi))} - ${at(Math.max(lit[0], lo))})"></span>` : ""}${p.published !== null ? `<span class="pub" style="left:${at(p.published)}"></span>` : ""}<input type="range" min="${lo}" max="${hi}" step="${by}" aria-label="${safe(p.name)}, slider"></div>
    <p class="hint" id="hint-${p.key}">${p.extra && p.published !== null ? "Watts has no such rule, so this starts at 0. " : p.published !== null ? `Published: <b>${number(p, p.published)}</b> ${safe(p.published === 1 ? p.unit.replace("people", "person") : p.unit)}. ` : `Unit: ${safe(p.unit)}. `}${lit ? `Paper's range: <b>${number(p, lit[0])} to ${number(p, lit[1])}</b>. ` : ""}${p.note ? safe(p.note) : ""} <span class="src">${safe(p.source)}.</span></p><p class="note" role="status" hidden></p></div>`);
  const num = $('input[type="number"]', box), slide = $('input[type="range"]', box);
  const set = (raw) => { const v = Number(raw); if (raw === "" || Number.isNaN(v)) { S.reasons = { ...S.reasons, [p.key]: "Type a number." }; return renderSettings(); } S.params[p.key] = v; pauseQuietly(); S.actions = []; delete S.reasons[p.key]; renderSettings(); rerun(); };
  slide.oninput = () => set(Number(slide.value).toFixed(digits(p)));
  num.onchange = () => set(num.value);
  return box;
}
$$("[data-params]").forEach((host) => { for (const p of model.params) if ((host.dataset.params === "main") === Boolean(p.main)) host.append(setting(p)); });
const row = $(".choices .row");
for (const k of model.networks) {
  const b = el(`<button class="choice" role="radio" aria-checked="false" data-key="${k.key}">${safe(k.name)}</button>`);
  b.onclick = () => { S.params.network = k.key; S.actions = []; pauseQuietly(); renderSettings(); rerun(); };
  row.append(b);
}
const upload = el(`<button class="choice" role="radio" aria-checked="false" data-key="upload">Upload…</button>`);
upload.onclick = () => { if (S.file && S.params.network !== "upload") { S.params.network = "upload"; S.actions = []; pauseQuietly(); renderSettings(); rerun(); } else $("#file").click(); };
row.append(upload);
$("#file").onchange = async (e) => {
  const file = e.target.files[0]; e.target.value = ""; if (!file) return;
  try {
    if (file.size > 12e6) throw new Error("The file is larger than 12 MB.");
    const t = readTies(await file.text());
    await engine.bind("upload_from", t.from); await engine.bind("upload_to", t.to);
    const got = await engine.ask("page_upload");
    S.file = { ...t, name: file.name, n: one(got.n), ties: one(got.ties), dropped: one(got.dropped) + t.skipped };
    pauseQuietly(); S.person = null;
    if (expected && expected.file === t.mark) { Object.assign(S, { params: expected.params, seed: expected.seed, actions: expected.actions }); notice(""); expected = null; }
    else { if (expected) notice("This is not the network the link was made with, so the run differs from the one that was shared."); else notice(""); expected = null; S.params.network = "upload"; S.actions = []; }
    renderSettings(); rerun();
  } catch (x) { notice(`That file can't be used. ${x.message}`); }
};
row.onkeydown = (e) => { const to = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!to) return; e.preventDefault(); const all = $$(".choice", row), next = all[(all.indexOf(document.activeElement) + to + all.length) % all.length]; next.focus(); if (next !== upload || S.file) next.click(); };
$("#published").onclick = () => { notice(""); expected = null; S.params = start(); S.actions = []; S.seed = 1; S.person = null; S.reasons = {}; pauseQuietly(); renderSettings(); rerun(); };
$("#seed").onclick = () => { S.seed++; S.actions = []; pauseQuietly(); rerun(S.played ? { step: 0, play: true } : {}); };
$("#play").onclick = () => (S.playing ? pause() : play());
$("#back").onclick = () => { pauseQuietly(); go(S.step - 1); };
$("#next").onclick = () => { S.played = true; pauseQuietly(); go(S.step + 1); };
$("#scrub").oninput = (e) => { S.played = true; pauseQuietly(); go(Number(e.target.value)); };
$("#shock").onclick = () => act({ do: "shock", people: Math.max(1, Math.round(S.run.n / 1000)) });
$("#hub").onclick = () => act({ do: "remove_hub" });
$("#move").onclick = () => act({ do: "move_ties", share: 0.1 });
$("#find").onsubmit = (e) => { e.preventDefault(); const v = Math.round(Number($("#who").value)); if (S.run && v >= 1 && v <= S.run.n) choose(v); else $(".who").textContent = S.run ? `Type a number from 1 to ${count(S.run.n)}.` : ""; };
$("#groups").onclick = async (e) => {
  if (S.groups) { S.groups = null; return render(); }
  e.target.disabled = true; e.target.textContent = "Detecting…";
  const run = S.run, g = await engine.ask("page_communities", S.step);
  if (run === S.run) S.groups = { group: g.group, modularity: one(g.modularity), groups: one(g.groups), largest: one(g.largest) };
  e.target.disabled = false; render();
};

// ---- Saving
const link = () => location.origin + location.pathname + location.search + (toLink(model, start(), S) || `#v=${model.version}`);
const say = (text) => ($("#save-say").textContent = text);
$("#link").onclick = async () => { try { await navigator.clipboard.writeText(link()); say(`Link copied.${S.params.network === "upload" ? " Your file is not in it, so whoever opens it will be asked for the same file." : ""}`); } catch { say(`Copy this link: ${link()}`); } };
$("#script").onclick = () => { save(`${model.slug}.R`, script(model, S, [engine.code("networks.R"), engine.code("rules.R")], S.params.network === "upload" ? "" : link()), "text/plain"); say("Saved an R script. It needs no packages, and it checks its result against this run."); };
$("#csv-steps").onclick = () => { save(`${model.slug}-steps.csv`, stepsCsv(S), "text/csv"); say("Saved one row per step."); };
$("#csv-agents").onclick = () => { save(`${model.slug}-agents.csv`, agentsCsv(S), "text/csv"); say("Saved one row per agent."); };
$("#png").onclick = async () => { save(`${model.slug}-${S.main}.png`, await picture(model, S, $(".body", views[S.main].box)), "image/png"); say("Saved the large view as a picture, with its settings."); };
addEventListener("hashchange", () => location.reload());

// A button in the text sets up a run: Watts's settings, plus whatever it changes.
function setUp({ params, seed, view, step, play: go }) {
  if (!engine) return;
  pauseQuietly(); notice(""); expected = null;
  Object.assign(S, { params: { ...start(), ...params }, seed, actions: [], person: null, reasons: {}, main: view, played: true });
  renderSettings(); $(".result").scrollIntoView({ behavior: still.matches ? "auto" : "smooth", block: "start" });
  rerun(go ? { step: 0, play: true } : { step });
}
words = createWords({ model, S, base, setUp });

// ---- Drawing the state ----------------------------------------------------------------
function renderViews() { const about = { ...S, looped: looped(), network: S.params.network }; for (const [name, v] of Object.entries(views)) if (v.box.offsetParent) v.draw(about, S.main === name); }
function renderSettings() {
  const kind = S.params.network;
  for (const p of model.params) {
    const box = $(`.param[data-key="${p.key}"]`), v = S.params[p.key], num = $('input[type="number"]', box), slide = $('input[type="range"]', box), note = $(".note", box);
    const fixed = kind === "upload" && ["z", "n"].includes(p.key), idle = fixed || p.not_for?.includes(kind) || (p.only_for && !p.only_for.includes(kind));
    box.hidden = Boolean(p.only_for) && idle; box.classList.toggle("off", Boolean(idle)); num.disabled = slide.disabled = Boolean(idle);
    const shown = fixed && S.run ? (p.key === "n" ? S.run.n : Number(S.run.average.toFixed(2))) : v;
    if (document.activeElement !== num || !S.reasons[p.key]) num.value = shown; slide.value = shown;
    const out = p.literature && (v < p.literature[0] || v > p.literature[1]);
    note.textContent = fixed ? "Set by the uploaded network." : idle ? p.why_not ?? "" : S.reasons[p.key] ? `Can't run: ${S.reasons[p.key]}` : p.extra && v !== p.published && !p.only_for ? "This rule is not in Watts's model, so there is no published result to compare with." : out ? `Outside the range in the paper (${number(p, p.literature[0])}${p.literature[0] === p.literature[1] ? " only" : ` to ${number(p, p.literature[1])}`}), so there is no published result to compare with.` : "";
    note.hidden = !note.textContent;
  }
  const net = kind === "upload" ? null : model.networks.find((k) => k.key === kind);
  upload.textContent = S.file ? "Your network" : "Upload…";
  $$(".choice").forEach((b) => { const is = b.dataset.key === kind; b.setAttribute("aria-checked", String(is)); b.tabIndex = is ? 0 : -1; });
  $("#net-what").innerHTML = !net ? `<b>${safe(S.file.name)}</b>: ${count(S.file.n)} people and ${count(S.file.ties)} ties${S.file.dropped ? ` (${count(S.file.dropped)} repeats, self-ties or incomplete lines dropped)` : ""}. It stays in your browser. Click again to change it.` : `${safe(net.what)} ${net.status === "published" ? "<b>This is the network in Watts's Figures 1 to 3.</b>" : "Not in Watts's paper."}`;
  $("#move").disabled = !S.run || kind === "mixed";
}
function renderSide() {
  const r = S.run; if (!r) return;
  const m = S.measures, f = (x, d) => (x === null || x === undefined ? "…" : Number(x).toFixed(d));
  $("#facts").innerHTML = [["Average degree", f(r.average, 2), "ties per person"], ["Maximum degree", count(Math.max(...sample(r.ties))), "the largest hub"], ["Clustering coefficient", m ? f(m.clustering, 3) : "…", "how often two of a person's neighbours know each other"], ["Average path length", m ? f(m.path_length, 1) : "…", "ties between two people, by the shortest route"], ["Giant component", m ? percent(m.largest_piece) : "…", "share of people in the largest connected piece"],
    ...(S.groups ? [["Communities", count(S.groups.groups), "groups more densely tied inside than out (Louvain method)"], ["Modularity", f(S.groups.modularity, 2), "how cleanly the network splits into them; 0 is no better than chance"]] : [])].map(([a, b, c]) => `<dt>${a}<span>${c}</span></dt><dd>${b}</dd>`).join("");
  const g = $("#groups"); g.textContent = S.groups ? "Hide communities" : "Detect communities"; g.disabled = S.params.network === "mixed";
}
const sample = (a) => { let top = 0; for (const x of a) if (x > top) top = x; return [top]; };
function renderPerson() {
  const p = answered, host = $(".who");
  if (!p) { host.innerHTML = `<p class="hint">Click any node in the network view or any mark in the agents view, or type a number.</p>`; return; }
  const s = S.step, off = p.on_at === null || p.on_at > s, need = p.need === null || !Number.isFinite(p.need) ? null : p.need;
  const called = S.params.network === "upload" && S.file ? ` (${safe(S.file.names[p.id - 1])})` : "";
  const lines = [`<b>Person ${count(p.id)}</b>${called} has degree ${count(p.ties)}${p.mixed ? " (tied to everyone else)" : ` (${plural(p.ties, "ties")})`}${need === null ? ". They are isolated, so nobody can influence them." : ` and a threshold of ${Number(p.threshold).toFixed(2)}, so they adopt once <b>${plural(need, "neighbours")}</b> ${need === 1 ? "has" : "have"}.`}`];
  if (need !== null) lines.push(need === 1 ? "<b>Vulnerable</b>, in Watts's term: a single adopting neighbour is enough." : "<b>Stable</b>, in Watts's term: no single neighbour can tip them.");
  if (p.gone_at !== null && p.gone_at <= s) lines.push(`Removed at step ${p.gone_at}.`);
  else if (p.how === 1) lines.push("They were a seed: an adopter from the start.");
  else if (!off) lines.push(p.how === 3 ? `A shock made them adopt at step ${p.on_at}.` : `They adopted at step ${p.on_at}${p.saw !== null ? `, after ${plural(p.saw, "neighbours")} had` : ""}.`);
  else lines.push(p.on_at === null ? "They never adopt in this run." : `Not yet an adopter. In this run they adopt at step ${p.on_at}.`);
  const nbs = p.neighbours.map((v, k) => { const gone = p.neighbours_gone[k] !== null && p.neighbours_gone[k] <= s, on = p.neighbours_on[k] !== null && p.neighbours_on[k] <= s; return `<button class="nb ${gone ? "gone" : on ? "on" : ""}" data-v="${v}" aria-label="Person ${v}, ${gone ? "removed" : on ? "adopted" : "not adopted"}">${v}</button>`; }).join("");
  host.innerHTML = lines.map((x) => `<p>${x}</p>`).join("") + (nbs ? `<div class="nbs">${nbs}${p.more ? `<span class="hint">and ${count(p.more)} more</span>` : ""}</div>` : "");
  $$(".nb", host).forEach((b) => (b.onclick = () => choose(Number(b.dataset.v))));
}
function render() {
  const r = S.run, ready = Boolean(r), s = S.step, end = ready && s === last();
  $$(".view").forEach((v) => v.classList.toggle("main", v.dataset.view === S.main));
  $$(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.view === S.main)));
  for (const id of ["#play", "#back", "#next", "#scrub", "#shock", "#hub", "#seed", "#who", "#groups", "#link", "#script", "#png", "#csv-steps", "#csv-agents", "#pin"]) $(id).disabled = !ready;
  if (!ready) return renderSettings();
  $("#back").disabled = s === 0; $("#next").disabled = end; $("#play").disabled = last() === 0;
  $("#play").innerHTML = S.playing ? "❚❚ Pause" : end && s > 0 ? "↺ Replay" : "▶ Play";
  Object.assign($("#scrub"), { max: Math.max(last(), 1), value: s }); $("#scrub").setAttribute("aria-valuetext", `Step ${s} of ${last()}`);
  $("#at").textContent = `STEP ${s} / ${last()}`;
  const share = r.size[s] / r.people[s], big = share > model.global, starters = S.params.seeds;
  $("#stat").textContent = percent(share); $("#stat").classList.toggle("null", end && !big);
  const who = starters === 1 ? "One seed" : `${count(starters)} seeds`, helped = S.actions.some((a) => a.do === "shock");
  $("#say").textContent = S.busy ? "Running…" : last() === 0 ? "No cascade: the seed convinced nobody." : s === 0 ? `${who} ${starters === 1 ? "has" : "have"} adopted. Press play to see who follows.` : !end ? `${plural(Math.max(0, r.size[s] - r.size[s - 1] + (r.people[s - 1] - r.people[s])), "people")} adopted this step.` : big ? `${helped ? "The cascade went global" : `${who} set off a global cascade`}.` : `The cascade stalled at ${plural(r.size[s], "people")}.`;
  $("#sub").textContent = `${count(r.size[s])} of ${count(r.people[s])} people have adopted by step ${s}. ${end ? `A cascade counts as global here above ${100 * model.global}% of the population.` : ""}${r.stopped ? " Stopped at 5,000 steps." : ""}`;
  $("#live").innerHTML = `STEP ${s}/${last()} <span class="quiet">·</span> N=${count(r.n)} <span class="quiet">·</span> SEED ${S.seed}`;
  const same = JSON.stringify(S.params) === JSON.stringify(start()) && !S.actions.length, extra = S.actions.length || S.params.network !== "random" || S.params.delay !== 0;
  $("#badge").textContent = same ? "Watts's settings" : extra ? "Changed rules: not in the paper" : "Watts's rules, your settings"; $("#badge").classList.toggle("extra", Boolean(extra)); $("#published").disabled = same && S.seed === 1;
  $("#act-at").textContent = `AT STEP ${s + 1}`;
  $("#shock").textContent = `Shock: make ${plural(Math.max(1, Math.round(r.n / 1000)), "people")} adopt`;
  $("#act-note").textContent = S.reasons.actions ?? ""; $("#act-note").hidden = !S.reasons.actions;
  $("#done").innerHTML = S.actions.map((a, k) => `<li><span><span class="mono">Step ${a.step}</span> &nbsp;${safe(actionText(a))}</span><button data-k="${k}">undo</button></li>`).join("");
  $$("#done button").forEach((b) => (b.onclick = () => { S.actions = S.actions.filter((_, k) => k !== Number(b.dataset.k)); pauseQuietly(); rerun({ step: s }); }));
  $("#drawn").textContent = S.groups ? `Colours: the six communities most common in this sample. Filled: adopted` : `${count(r.drawn.length)} of ${count(r.n)} nodes drawn, sampled outwards from the seed and the largest hub`;
  renderSettings(); renderViews(); renderSide();
}

// ---- Start -------------------------------------------------------------------------------
const clock = () => { $("#clock").textContent = `${new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date())} · IST`; };
clock(); setInterval(clock, 10000);
render(); renderPerson();
const ready = async () => { while (asking) await new Promise((r) => setTimeout(r, 30)); };
startEngine({ base, files: model.files, warmUp: "invisible(page_run(list(n = 500), 1, list()))",
  onProgress: (x, what, more) => $$(".loading").forEach((l) => { $("i", l).style.width = `${100 * x}%`; $(".what-now", l).textContent = what; if (more) $(".long", l).textContent = more; }) })
  .then(async (e) => {
    engine = e; lab = createLab({ model, S, ask: engine.ask, describe: (a) => a.map((x) => `step ${x.step}: ${actionText(x).toLowerCase()}`).join("; ") || "none" });
    if (linked) { if (linked.version !== model.version) notice(`This link was made with model version ${linked.version}, and this is ${model.version}. The run may differ from the one that was shared.`); else if (linked.wrong.length) notice(`Part of this link could not be read (${linked.wrong.join(", ")}), so the published value is used there.`); }
    if (expected) notice("This link uses a network from a file, which is never stored in the link. To see the shared run, choose the same file.", "Choose the file", () => $("#file").click());
    await rerun(); await ready(); $$(".loading").forEach((l) => l.remove()); document.documentElement.dataset.ready = "yes"; })
  .catch((e) => { console.error(e); $$(".loading").forEach((l) => { $(".what-now", l).textContent = "R could not start"; $(".long", l).textContent = "Reload the page to try again. If it keeps failing, your browser may be too old or low on memory."; $(".bar", l).remove(); }); });
