// One model page. Everything on screen is drawn from one state, S. The views read it and
// never talk to each other, so they cannot disagree.
//
// What differs between models is in models/<slug>/js/kind.js, called `my` here: views, acts
// (buttons), actionText/actionOut/actionIn (interventions as words and in links), headline,
// facts, person, settingsText, the CSV files, script, lab (experiments) and figures.
// A model whose runs take long also has `more`: the first part shows at once, and the rest
// is asked for while it plays.
import { startEngine, one } from "./engine.js";
import { count } from "./draw.js";
import { createLab } from "./lab.js";
import { createWords } from "./words.js";
import { toLink, fromLink, readTies, save, script, picture } from "./share.js";

const model = JSON.parse(document.getElementById("model").textContent);
const base = new URL(document.documentElement.dataset.base, location.href);
const my = (await import(new URL(`models/${model.slug}/js/kind.js`, base))).default({ model });
const $ = (s, from = document) => from.querySelector(s), $$ = (s, from = document) => [...from.querySelectorAll(s)];
const el = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; };
const safe = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const still = matchMedia("(prefers-reduced-motion: reduce)");
const start = () => ({ ...Object.fromEntries(model.params.map((p) => [p.key, p.value])), ...(model.networks ? { network: model.networks[0].key } : {}) });

const S = { params: start(), seed: 1, actions: [], run: null, step: 0, playing: false, played: false, main: model.lead, person: null, groups: null, measures: null, reasons: {}, busy: false, file: null, mine: [] };
const linked = fromLink(model, my, start(), location.hash);
let expected = null;                      // a link that needs a file we don't have yet
if (linked) { if (linked.params.network === "upload") expected = linked; else Object.assign(S, { params: linked.params, seed: linked.seed, actions: linked.actions }); }
window.cabinet = S;                       // for the tests, and for the curious
let engine = null, lab = null, words = null;

// ---- Asking R -----------------------------------------------------------------
let wanted = null, asking = false;

async function rerun(then = {}) {
  wanted = then;
  if (asking || !engine) return;
  asking = true;
  const slow = setTimeout(() => { S.busy = true; render(); }, 250);
  while (wanted) {
    const goal = wanted; wanted = null; S.moved = false;
    const answer = await engine.ask("page_run", S.params, S.seed, S.actions);
    if (wanted) continue;
    if (answer.blocked) {
      S.reasons = Object.fromEntries(Object.entries(answer.blocked).map(([k, v]) => [k, one(v)]));
      if (!S.run) { notice(`This link asks for something the model can't run: ${Object.values(S.reasons)[0]} Showing ${my.authors}'s settings instead.`); Object.assign(S, { params: start(), seed: 1, actions: [], reasons: {} }); wanted = {}; continue; }
      if (S.reasons.actions) S.actions.pop(); break;
    }
    S.reasons = {}; S.run = my.kept(answer); S.groups = null; S.measures = null;
    my.onRun?.(S);
    if (S.person > S.run.n) S.person = null;
    let goTo = goal.step ?? (S.played ? Infinity : 0);
    const land = () => { S.step = Math.min(goTo, last()); if (S.step === last() && whole()) S.run.seen = true; };   // how it ends stays hidden until it has been played
    land();
    if (goal.play) play(); else S.playing = false;
    if (my.more) {                                   // the rest of a long run, a stretch at a time
      const run = S.run; opened(); render();
      while (!whole() && !wanted) { await my.more(engine.ask, run); if (!wanted && !goal.play && goTo > S.step && !S.moved) land(); render(); lab?.step(); }
    }
  }
  clearTimeout(slow); S.busy = false; asking = false;
  if (S.run && !Object.keys(S.reasons).length) history.replaceState(null, "", location.pathname + location.search + (expected ? location.hash : toLink(model, my, start(), S)));
  render(); lab?.render(); words?.render(); askPerson(); askMeasures();
}
// The page can be used from here on.
function opened() { $$(".loading").forEach((l) => l.remove()); document.documentElement.dataset.ready = "yes"; }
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
  if (v === S.person) { answered = my.person.kept(p); renderPerson(); }
}

// ---- Moving through a run -------------------------------------------------------
let timer = 0;
const last = () => (S.run ? S.run.last : 0), whole = () => !S.run?.total || S.run.last >= S.run.total, final = () => (S.run ? S.run.total ?? S.run.last : 0);
function go(step) { S.moved = true; S.step = Math.max(0, Math.min(step, last())); if (S.step === last() && whole()) { S.run.seen = true; S.playing = false; } render(); lab?.step(); if (S.person && !S.playing) askPerson(); }
function play() {
  if (!S.run) return;
  S.played = true;
  if (S.step >= last() && whole()) S.step = 0;
  if (still.matches) return go(last());
  S.playing = last() > 0; clearTimeout(timer);
  const pace = Math.min(560, 12000 / final()), jump = pace < 16 ? Math.ceil(16 / pace) : 1;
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
const looped = () => S.actions.filter((a) => a.do === "change" && a.step <= S.step + 1).reduce((was, a) => a.to[my.loop] ?? was, true);
function switchLoop(onNow) {
  const whole = S.step === 0 || S.step === last();       // from the start, unless paused part-way
  if (whole) { S.actions = onNow ? S.actions.filter((a) => a.do !== "change") : [...S.actions.filter((a) => a.do !== "change")]; if (!onNow) S.actions.unshift({ step: 1, do: "change", to: { [my.loop]: false } }); S.played = true; pauseQuietly(); rerun({ step: 0, play: true }); }
  else act({ do: "change", to: { [my.loop]: onNow } });
}
const actionText = my.actionText;

// ---- Views ------------------------------------------------------------------------
const views = Object.fromEntries($$(".view").map((box) => [box.dataset.view, { box, ...my.views[box.dataset.view]($(".body", box), { onSwitch: switchLoop }) }]));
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
    <p class="hint" id="hint-${p.key}">${p.extra && p.published !== null ? `${my.noRule} ` : p.published !== null ? `Published: <b>${number(p, p.published)}</b> ${safe(p.published === 1 ? p.unit.replace("people", "person") : p.unit)}. ` : `Unit: ${safe(p.unit)}. `}${lit ? `${my.range}: <b>${number(p, lit[0])} to ${number(p, lit[1])}</b>. ` : ""}${p.note ? safe(p.note) : ""} <span class="src">${safe(p.source)}.</span></p><p class="note" role="status" hidden></p></div>`);
  const num = $('input[type="number"]', box), slide = $('input[type="range"]', box);
  const set = (raw) => { const v = Number(raw); if (raw === "" || Number.isNaN(v)) { S.reasons = { ...S.reasons, [p.key]: "Type a number." }; return renderSettings(); } S.params[p.key] = v; pauseQuietly(); S.actions = []; delete S.reasons[p.key]; renderSettings(); rerun(); };
  slide.oninput = () => set(Number(slide.value).toFixed(digits(p)));
  num.onchange = () => set(num.value);
  return box;
}
$$("[data-params]").forEach((host) => { for (const p of model.params) if ((host.dataset.params === "main") === Boolean(p.main)) host.append(setting(p)); });
let row = null, upload = null;
if (!model.networks) $(".choices")?.remove();
else {
  row = $(".choices .row");
  for (const k of model.networks) {
    const b = el(`<button class="choice" role="radio" aria-checked="false" data-key="${k.key}">${safe(k.name)}</button>`);
    b.onclick = () => { S.params.network = k.key; S.actions = []; pauseQuietly(); renderSettings(); rerun(); };
    row.append(b);
  }
  upload = el(`<button class="choice" role="radio" aria-checked="false" data-key="upload">Upload…</button>`);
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
}
$("#published").onclick = () => { notice(""); expected = null; S.params = start(); S.actions = []; S.seed = 1; S.person = null; S.reasons = {}; pauseQuietly(); renderSettings(); rerun(); };
$("#seed").onclick = () => { S.seed++; S.actions = []; pauseQuietly(); rerun(S.played ? { step: 0, play: true } : {}); };
$("#play").onclick = () => (S.playing ? pause() : play());
$("#back").onclick = () => { pauseQuietly(); go(S.step - 1); };
$("#next").onclick = () => { S.played = true; pauseQuietly(); go(S.step + 1); };
$("#scrub").oninput = (e) => { S.played = true; pauseQuietly(); go(Number(e.target.value)); };
for (const a of my.acts) { const b = el(`<button class="btn" id="${a.id}">${safe(a.name(S))}</button>`); b.onclick = () => act(a.make(S)); $("#acts").append(b); }
$("#find").onsubmit = (e) => { e.preventDefault(); const v = Math.round(Number($("#who").value)); if (S.run && v >= 1 && v <= S.run.n) choose(v); else $(".who").textContent = S.run ? `Type a number from 1 to ${count(S.run.n)}.` : ""; };
if ($("#groups")) $("#groups").onclick = async (e) => {
  if (S.groups) { S.groups = null; return render(); }
  e.target.disabled = true; e.target.textContent = "Detecting…";
  const run = S.run, g = await engine.ask("page_communities", S.step);
  if (run === S.run) S.groups = { group: g.group, modularity: one(g.modularity), groups: one(g.groups), largest: one(g.largest) };
  e.target.disabled = false; render();
};

// ---- Saving
const link = () => location.origin + location.pathname + location.search + (toLink(model, my, start(), S) || `#v=${model.version}`);
const say = (text) => ($("#save-say").textContent = text);
$("#link").onclick = async () => { try { await navigator.clipboard.writeText(link()); say(`Link copied.${S.params.network === "upload" ? " Your file is not in it, so whoever opens it will be asked for the same file." : ""}`); } catch { say(`Copy this link: ${link()}`); } };
$("#script").onclick = () => { save(`${model.slug}.R`, script(model, S, my, my.code.map((f) => engine.code(f)), S.params.network === "upload" ? "" : link()), "text/plain"); say("Saved an R script. It needs no packages, and it checks its result against this run."); };
$("#csv-steps").onclick = () => { save(`${model.slug}-steps.csv`, my.stepsCsv(S), "text/csv"); say(`Saved one row per ${my.tick ?? "step"}.`); };
$("#csv-agents").onclick = () => { save(`${model.slug}-agents.csv`, my.agentsCsv(S), "text/csv"); say("Saved one row per agent."); };
$("#png").onclick = async () => { save(`${model.slug}-${S.main}.png`, await picture(model, my, S, $(".body", views[S.main].box)), "image/png"); say("Saved the large view as a picture, with its settings."); };
addEventListener("hashchange", () => location.reload());

// A button in the text sets up a run: the published settings, plus whatever it changes.
function setUp({ params, seed, view, step, play: go }) {
  if (!engine) return;
  pauseQuietly(); notice(""); expected = null;
  Object.assign(S, { params: { ...start(), ...params }, seed, actions: [], person: null, reasons: {}, main: view, played: true });
  renderSettings(); $(".result").scrollIntoView({ behavior: still.matches ? "auto" : "smooth", block: "start" });
  rerun(go ? { step: 0, play: true } : { step });
}
words = createWords({ model, my, S, base, setUp });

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
    note.textContent = fixed ? "Set by the uploaded network." : idle ? p.why_not ?? "" : S.reasons[p.key] ? `Can't run: ${S.reasons[p.key]}` : p.extra && v !== p.published && !p.only_for ? my.notHere : out ? `${my.outside} (${number(p, p.literature[0])}${p.literature[0] === p.literature[1] ? " only" : ` to ${number(p, p.literature[1])}`}), so there is no published result to compare with.` : "";
    note.hidden = !note.textContent;
  }
  if (!model.networks) return;
  const net = kind === "upload" ? null : model.networks.find((k) => k.key === kind);
  upload.textContent = S.file ? "Your network" : "Upload…";
  $$(".choice").forEach((b) => { const is = b.dataset.key === kind; b.setAttribute("aria-checked", String(is)); b.tabIndex = is ? 0 : -1; });
  $("#net-what").innerHTML = !net ? `<b>${safe(S.file.name)}</b>: ${count(S.file.n)} people and ${count(S.file.ties)} ties${S.file.dropped ? ` (${count(S.file.dropped)} repeats, self-ties or incomplete lines dropped)` : ""}. It stays in your browser. Click again to change it.` : `${safe(net.what)} ${net.status === "published" ? `<b>${my.isTheirs}</b>` : my.notTheirs}`;
}
function renderSide() {
  const r = S.run; if (!r) return;
  $("#facts").innerHTML = my.facts(S);
  const g = $("#groups"); if (g) g.textContent = S.groups ? "Hide communities" : "Detect communities"; if (g) g.disabled = S.params.network === "mixed";
}
function renderPerson() {
  const p = answered, host = $(".who");
  if (!p) { host.innerHTML = `<p class="hint">${my.person.ask}</p>`; return; }
  host.innerHTML = my.person.html(p, S);
  $$(".nb", host).forEach((b) => (b.onclick = () => choose(Number(b.dataset.v))));
}
function render() {
  const r = S.run, ready = Boolean(r), s = S.step, end = ready && s === last() && whole();
  $$(".view").forEach((v) => v.classList.toggle("main", v.dataset.view === S.main));
  $$(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.view === S.main)));
  for (const id of ["#play", "#back", "#next", "#scrub", ...my.acts.map((a) => `#${a.id}`), "#seed", "#who", "#groups", "#link", "#png"]) if ($(id)) $(id).disabled = !ready;
  for (const id of ["#script", "#csv-steps", "#csv-agents", "#pin"]) $(id).disabled = !ready || !whole();
  if (!ready) return renderSettings();
  $("#back").disabled = s === 0; $("#next").disabled = s === last(); $("#play").disabled = final() === 0;
  $("#play").innerHTML = S.playing ? "❚❚ Pause" : end && s > 0 ? "↺ Replay" : "▶ Play";
  Object.assign($("#scrub"), { max: Math.max(final(), 1), value: s }); $("#scrub").setAttribute("aria-valuetext", `${my.Tick ?? "Step"} ${s} of ${final()}`);
  $("#at").textContent = `${(my.tick ?? "step").toUpperCase()} ${s} / ${final()}`;
  const h = my.headline(S);
  $("#stat").textContent = h.number; $("#stat").classList.toggle("null", h.dull);
  $("#say").textContent = S.busy ? "Running…" : h.say; $("#sub").textContent = h.sub;
  $("#live").innerHTML = `${(my.tick ?? "step").toUpperCase()} ${s}/${final()} <span class="quiet">·</span> N=${count(r.n)} <span class="quiet">·</span> SEED ${S.seed}`;
  const same = JSON.stringify(S.params) === JSON.stringify(start()) && !S.actions.length, extra = my.changed(S);
  $("#badge").textContent = same ? `${my.authors}'s settings` : extra ? "Changed rules: not in the paper" : `${my.authors}'s rules, your settings`; $("#badge").classList.toggle("extra", Boolean(extra)); $("#published").disabled = same && S.seed === 1;
  $("#act-at").textContent = `AT ${(my.tick ?? "step").toUpperCase()} ${s + 1}`;
  for (const a of my.acts) { const b = $(`#${a.id}`); b.textContent = a.name(S); if (a.off?.(S)) b.disabled = true; }
  $("#act-note").textContent = S.reasons.actions ?? ""; $("#act-note").hidden = !S.reasons.actions;
  $("#done").innerHTML = S.actions.map((a, k) => `<li><span><span class="mono">${my.Tick ?? "Step"} ${a.step}</span> &nbsp;${safe(actionText(a))}</span><button data-k="${k}">undo</button></li>`).join("");
  $$("#done button").forEach((b) => (b.onclick = () => { S.actions = S.actions.filter((_, k) => k !== Number(b.dataset.k)); pauseQuietly(); rerun({ step: s }); }));
  if ($("#drawn")) $("#drawn").textContent = my.drawn(S);
  renderSettings(); renderViews(); renderSide();
}

// ---- Start -------------------------------------------------------------------------------
const clock = () => { $("#clock").textContent = `${new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date())} · IST`; };
clock(); setInterval(clock, 10000);
render(); renderPerson();
const ready = async () => { while (asking) await new Promise((r) => setTimeout(r, 30)); };
startEngine({ base, files: model.files, warmUp: my.warmUp,
  onProgress: (x, what, more) => $$(".loading").forEach((l) => { $("i", l).style.width = `${100 * x}%`; $(".what-now", l).textContent = what; if (more) $(".long", l).textContent = more; }) })
  .then(async (e) => {
    engine = e; lab = createLab({ model, my, S, ask: engine.ask, describe: (a) => a.map((x) => `${my.tick ?? "step"} ${x.step}: ${actionText(x).toLowerCase()}`).join("; ") || "none" });
    if (linked) { if (linked.version !== model.version) notice(`This link was made with model version ${linked.version}, and this is ${model.version}. The run may differ from the one that was shared.`); else if (linked.wrong.length) notice(`Part of this link could not be read (${linked.wrong.join(", ")}), so the published value is used there.`); }
    if (expected) notice("This link uses a network from a file, which is never stored in the link. To see the shared run, choose the same file.", "Choose the file", () => $("#file").click());
    await rerun(); await ready(); opened(); })
  .catch((e) => { console.error(e); $$(".loading").forEach((l) => { $(".what-now", l).textContent = "R could not start"; $(".long", l).textContent = "Reload the page to try again. If it keeps failing, your browser may be too old or low on memory."; $(".bar", l).remove(); }); });
