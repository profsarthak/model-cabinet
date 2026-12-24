// Links, downloads and uploads. A run is fully described by its settings, seed and
// interventions, so that is all a link carries.
import { toR } from "./engine.js";
import { count, percent } from "./draw.js";

// ---- Links -----------------------------------------------------------------------
const actionOut = (a) => ({ shock: () => `${a.step}:shock:${a.people}`, remove_hub: () => `${a.step}:hub`, move_ties: () => `${a.step}:rewire:${a.share}`, change: () => `${a.step}:loop:${a.to.reinforcing ? "on" : "off"}` })[a.do]();
function actionIn(text) {
  const [step, what, x] = text.split(":"), at = Number(step);
  if (!Number.isInteger(at) || at < 1) return null;
  if (what === "shock" && Number(x) >= 1) return { step: at, do: "shock", people: Number(x) };
  if (what === "hub") return { step: at, do: "remove_hub" };
  if (what === "rewire" && Number(x) >= 0) return { step: at, do: "move_ties", share: Number(x) };
  if (what === "loop" && (x === "on" || x === "off")) return { step: at, do: "change", to: { reinforcing: x === "on" } };
  return null;
}
export function toLink(model, start, S) {
  const parts = [`v=${model.version}`, `seed=${S.seed}`];
  for (const [k, v] of Object.entries(S.params)) if (v !== start[k]) parts.push(`${k}=${encodeURIComponent(v)}`);
  if (S.params.network === "upload" && S.file) parts.push(`file=${S.file.mark}`);
  if (S.actions.length) parts.push(`do=${S.actions.map(actionOut).join("~")}`);
  return parts.length === 2 && S.seed === 1 ? "" : `#${parts.join("&")}`;
}
export function fromLink(model, start, hash) {
  if (!hash || hash === "#") return null;
  const got = Object.fromEntries(hash.slice(1).split("&").map((p) => { const k = p.indexOf("="); try { return [p.slice(0, k), decodeURIComponent(p.slice(k + 1))]; } catch { return [p.slice(0, k), ""]; } }));
  if (!got.v) return null;
  const out = { params: { ...start }, seed: 1, actions: [], file: got.file ?? null, wrong: [], version: got.v };
  const seed = Number(got.seed); if (Number.isInteger(seed)) out.seed = seed; else if (got.seed !== undefined) out.wrong.push("seed");
  for (const p of model.params) if (p.key in got) { const v = Number(got[p.key]); if (got[p.key] !== "" && Number.isFinite(v)) out.params[p.key] = v; else out.wrong.push(p.name.toLowerCase()); }
  if (got.network) { if (got.network === "upload" || model.networks.some((k) => k.key === got.network)) out.params.network = got.network; else out.wrong.push("network"); }
  if (got.do) for (const t of got.do.split("~")) { const a = actionIn(t); if (a) out.actions.push(a); else out.wrong.push("intervention"); }
  return out;
}

// ---- Uploads ----------------------------------------------------------------------
// Two columns, one tie per line, split by comma, semicolon, tab or spaces.
export function readTies(text, most = { people: 20000, ties: 200000 }) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/).filter((l) => l.trim() && !l.startsWith("#") && !l.startsWith("%"));
  if (!lines.length) throw new Error("The file is empty.");
  const split = [",", ";", "\t"].find((c) => lines[0].includes(c)) ?? /\s+/;
  const rows = lines.map((l) => l.trim().split(split).map((x) => x.trim().replace(/^"(.*)"$/, "$1")));
  const words = /^(from|to|source|target|src|dst|ego|alter|node ?[12ab]?|person ?[12ab]?|id ?[12]?|[iv][12]|[xyij])$/i;
  if (rows[0].length >= 2 && words.test(rows[0][0]) && words.test(rows[0][1])) rows.shift();
  const short = rows.findIndex((r) => r.length < 2 || !r[0] || !r[1]);
  if (!rows.length || short === 0) throw new Error("Each line needs two columns: the two people a tie joins, such as “Asha,Ben”.");
  const names = new Map(), from = [], to = [], id = (x) => { if (!names.has(x)) names.set(x, names.size + 1); return names.get(x); };
  let skipped = 0;
  for (const r of rows) { if (r.length < 2 || !r[0] || !r[1]) { skipped++; continue; } from.push(id(r[0])); to.push(id(r[1])); }
  if (names.size < 10) throw new Error(`It has ${count(names.size)} people. The model needs at least 10.`);
  if (names.size > most.people) throw new Error(`That is ${count(names.size)} people. The limit is ${count(most.people)}.`);
  if (from.length > most.ties) throw new Error(`That is ${count(from.length)} ties. The limit is ${count(most.ties)}.`);
  let h = 2166136261;                              // a short fingerprint, so a link can tell whether it is the same file
  for (const s of [...names.keys(), ...from, ...to]) for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return { from, to, names: [...names.keys()], skipped, mark: `${names.size}-${from.length}-${(h >>> 0).toString(36)}` };
}

// ---- Downloads ----------------------------------------------------------------------
export function save(name, content, type) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const cell = (x) => (x === null || x === undefined ? "" : /[",\n]/.test(String(x)) || /^[=+\-@]/.test(String(x)) && Number.isNaN(Number(x)) ? `"${String(x).replaceAll('"', '""')}"` : String(x));
export const toCsv = (rows) => rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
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

// An R script that reproduces the run with nothing but base R, and checks itself.
export function script(model, S, code, link) {
  const up = S.params.network === "upload", params = Object.fromEntries(Object.entries(S.params).filter(([k]) => !(up && ["network", "z", "n"].includes(k))));
  const wrap = (x) => x.join(", ").replace(/(.{1,96})(, |$)/g, "$1$2\n  ").trimEnd();
  return `# ${model.title}: one run from Model Cabinet, model version ${model.version}
# ${settingsText(model, S)}
# After ${model.paper.cite}, "${model.paper.title}", ${model.paper.where}. ${model.paper.url}
${link ? `# The same run on the site: ${link}\n` : ""}#
# Copyright (c) 2026 Sarthak Mohanty. MIT licence: reuse this code freely, keeping this notice.
# Full text: https://opensource.org/license/mit
#
# Needs only R itself (written for 4.5 and 4.6), no packages. Run it from top to bottom.

${code.join("\n\n")}

# ==== This run ====================================================================
${up ? `\nties_from <- c(\n  ${wrap(S.file.from)})\nties_to <- c(\n  ${wrap(S.file.to)})\n` : ""}
result <- simulate(
  params = ${toR(params)},
  seed = ${S.seed},
  actions = ${toR(S.actions)}${up ? ",\n  network = net_from_ties(ties_from, ties_to)" : ""})

print(data.frame(step = seq_along(result$size) - 1, adopters = result$size, population = result$people))

# The number of adopters at each step, as seen in the browser.
in_browser <- c(
  ${wrap(S.run.size)})
if (identical(as.numeric(result$size), as.numeric(in_browser))) {
  message("This matches the run in the browser exactly.")
} else {
  warning("This does not match the run in the browser. Check that the R version is 3.6 or later.")
}

plot(seq_along(result$size) - 1, result$size, type = "s", xlab = "Step", ylab = "Adopters", main = ${toR(model.title)})
`;
}

// The large view as a picture, with its settings written underneath.
export async function picture(model, S, box) {
  const d = 2, w = box.clientWidth, h = box.clientHeight, foot = 74, c = Object.assign(document.createElement("canvas"), { width: w * d, height: (h + foot + 40) * d }), g = c.getContext("2d");
  const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim();
  g.scale(d, d); g.fillStyle = v("--paper"); g.fillRect(0, 0, w, h + foot + 40);
  g.fillStyle = v("--ink-900"); g.font = `700 16px ${v("--font-display")}`; g.fillText(`${model.title}: ${model.views[S.main].name.toLowerCase()} view, step ${S.step} of ${S.run.size.length - 1}`, 14, 26);
  const at = box.getBoundingClientRect();
  for (const piece of box.querySelectorAll("canvas, svg")) {
    const r = piece.getBoundingClientRect(); if (!r.width) continue;
    let image = piece;
    if (piece.tagName.toLowerCase() === "svg") {
      const copy = piece.cloneNode(true); copy.setAttribute("xmlns", "http://www.w3.org/2000/svg"); copy.setAttribute("width", r.width); copy.setAttribute("height", r.height);
      const style = document.createElementNS("http://www.w3.org/2000/svg", "style"); style.textContent = `text{font-family:${v("--font-mono").replaceAll('"', "'")};fill:${v("--ink-700")}}.big{font-weight:700;fill:${v("--ink-900")}}`; copy.prepend(style);
      image = new Image(); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`; await image.decode();
    }
    g.drawImage(image, r.left - at.left, r.top - at.top + 40, r.width, r.height);
  }
  g.fillStyle = v("--ink-500"); g.font = `400 11.5px ${v("--font-body")}`;
  const words = `${settingsText(model, S)}. ${percent(S.run.size[S.step] / S.run.people[S.step])} have adopted.`.split(" "); let line = "", y = h + 62;
  for (const word of words) { if (g.measureText(`${line} ${word}`).width > w - 28) { g.fillText(line, 14, y); y += 17; line = word; } else line = line ? `${line} ${word}` : word; }
  g.fillText(line, 14, y); g.fillText(`Model Cabinet, model version ${model.version}, after ${model.paper.cite}.`, 14, y + 17);
  return new Promise((r) => c.toBlob(r, "image/png"));
}
