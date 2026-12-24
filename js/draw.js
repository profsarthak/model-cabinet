// Small helpers shared by the views.
export const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
let kept;
export const ink = () => (kept ??= Object.fromEntries(Object.entries({
  ink: "--ink-900", soft: "--ink-500", hair: "--hair", paper: "--paper", bone: "--bone", deep: "--bone-dk", orange: "--orange-500", pale: "--orange-200", faint: "--orange-100", none: "--null-fg", sage: "--sage-dk",
}).map(([k, v]) => [k, css(v)])));
export const cats = () => [1, 2, 3, 4, 5, 6].map((k) => css(`--cat-${k}`));

// Match a canvas to its box and the screen's sharpness, and clear it.
export function fit(canvas) {
  const { clientWidth: w, clientHeight: h } = canvas, d = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
  const g = canvas.getContext("2d");
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
  return { g, w, h };
}
export const count = (x) => Math.round(x).toLocaleString("en-GB");
export function percent(x) {
  if (x === 0 || x === 1) return `${100 * x}%`;
  if (x < 0.001) return "<0.1%";
  if (x > 0.999) return ">99.9%";
  return `${(100 * x).toFixed(1)}%`;
}
export const plural = (n, word) => `${count(n)} ${n === 1 ? (word === "people" ? "person" : word.replace(/s$/, "")) : word}`;

// How things stood after `step`.
export const isOn = (run, v, step) => run.on_at[v] !== null && run.on_at[v] <= step && !(run.gone_at[v] !== null && run.gone_at[v] <= step);
export const isGone = (run, v, step) => run.gone_at[v] !== null && run.gone_at[v] <= step;
