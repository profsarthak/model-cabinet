// Runs R in the background and passes questions to it, one at a time.
// R does the modelling; everything on screen is drawn by the page.
const plain = (x) => {
  if (x === null || typeof x !== "object" || !("values" in x)) return x;
  const v = x.values.map(plain);
  return x.names && x.names.some(Boolean) ? Object.fromEntries(x.names.map((k, i) => [k, v[i]])) : v;
};
// R keeps single numbers as vectors of length one.
export const one = (x) => (Array.isArray(x) ? x[0] : x);

// JavaScript values as R code. Only plain numbers, yes/no, text and lists of them.
export function toR(x) {
  if (x === null || x === undefined) return "NULL";
  if (typeof x === "boolean") return x ? "TRUE" : "FALSE";
  if (typeof x === "number") { if (!Number.isFinite(x)) return "NA_real_"; return String(x); }
  if (typeof x === "string") return JSON.stringify(x);
  if (Array.isArray(x)) return `list(${x.map(toR).join(", ")})`;
  return `list(${Object.entries(x).map(([k, v]) => `${k} = ${toR(v)}`).join(", ")})`;
}

// Fetch a file, trying again if the connection drops for a moment.
async function get(url, tries = 3) {
  for (let k = 1; ; k++) {
    try { const r = await fetch(url); if (r.ok) return r; if (r.status < 500 || k === tries) throw new Error(`${url} answered ${r.status}`); }
    catch (e) { if (k === tries || !(e instanceof TypeError)) throw e; }
    await new Promise((r) => setTimeout(r, 400 * k));
  }
}

export async function startEngine({ base, files, warmUp, onProgress }) {
  onProgress(0.08, "Downloading R", "About 14 MB on a first visit, then kept by your browser.");
  const code = Promise.all(files.map(async (f) => {
    return (await (await get(new URL(f, base))).text()).replaceAll("\r", "");   // R does not accept Windows line endings
  }));
  const { WebR, ChannelType } = await import(new URL("webr/webr.js", base));
  const webR = new WebR({ baseUrl: new URL("webr/", base).href, channelType: ChannelType.PostMessage });
  // R holds a lot of memory. Let it go when the visitor leaves, or the browser may keep every
  // visited copy alive; if they come back to a kept page, start afresh.
  addEventListener("pagehide", () => webR.close());
  addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
  onProgress(0.3, "Starting R", "R runs in your browser. Nothing you do here is sent anywhere.");
  await webR.init();
  onProgress(0.75, "Loading the model", "");
  const texts = await code;
  for (const c of texts) await webR.evalRVoid(c);
  onProgress(0.9, "Warming up", "");
  await webR.evalRVoid(warmUp);
  onProgress(1, "Ready", "");
  let line = Promise.resolve();
  return {
    code: (ends) => texts[files.findIndex((f) => f.endsWith(ends))],
    bind: (name, numbers) => webR.objs.globalEnv.bind(name, numbers),
    ask(name, ...args) {
      const next = line.then(async () => {
        const r = await webR.evalR(`${name}(${args.map(toR).join(", ")})`);
        try { return plain(await r.toJs()); } finally { webR.destroy(r); }
      });
      line = next.catch(() => {});
      return next;
    },
  };
}
