// The row of cabinets: opening the doors, and moving the camera along.
// The address remembers the open cabinet (#networks), so going back finds it open. Nothing is stored.
const $ = (s, from = document) => from.querySelector(s), room = $("#room"), all = [...room.children], calm = matchMedia("(prefers-reduced-motion: reduce)");
const OPEN = 1900, PAN = 1150;
let here = -1, move = 0;

const isOpen = (c) => c.classList.contains("open"), name = (c) => $("h2", c).textContent, quietly = { preventScroll: true, focusVisible: false };
const remember = (c) => history.replaceState(null, "", c ? "#" + c.dataset.cabinet : location.pathname + location.search);

function open(c, focus = $("a.place", c) ?? $(".shut", c)) {
  const go = $("button.opener", c); if (!go) return;
  c.classList.remove("closing"); c.classList.add("open"); go.setAttribute("aria-expanded", "true"); $(".shut", c).hidden = false; remember(c);
  setTimeout(() => { if (isOpen(c)) focus.focus(quietly); }, calm.matches ? 0 : OPEN / 2);
}
function shut(c, leaving) {
  if (!isOpen(c)) return;
  const go = $("button.opener", c); c.classList.add("closing"); c.classList.remove("open"); go.setAttribute("aria-expanded", "false"); $(".shut", c).hidden = true; remember(null);
  if (!leaving) go.focus(quietly);
  setTimeout(() => c.classList.remove("closing"), calm.matches ? 0 : OPEN);
}

// The camera. Doors close behind you, so that neighbours' doors never tangle.
function arrive(i) {
  if (i === here) return;
  here = i; all.forEach((c, k) => { c.classList.toggle("here", k === i); if (k !== i) shut(c, true); });
  const prev = $("#prev"), next = $("#next"); prev.disabled = i === 0; next.disabled = i === all.length - 1;
  prev.textContent = i > 0 ? "← " + name(all[i - 1]) : ""; next.textContent = i < all.length - 1 ? name(all[i + 1]) + " →" : "";
  $("#marks").innerHTML = all.map((_, k) => `<i${k === i ? ' class="on"' : ""}></i>`).join("");
}
function pan(i, jump) {
  if (i < 0 || i >= all.length) return;
  const c = all[i], from = room.scrollLeft, to = c.offsetLeft - (room.clientWidth - c.offsetWidth) / 2, start = performance.now(), mine = ++move;
  all.forEach((x, k) => { if (k !== i) shut(x, true); });
  if (jump || calm.matches || Math.abs(to - from) < 2) { room.classList.remove("panning"); room.scrollLeft = to; arrive(i); return; }
  room.classList.add("panning");
  const ease = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
  (function step(now) {
    if (mine !== move) return;
    const x = Math.min(1, Math.max(0, (now - start) / PAN)); room.scrollLeft = from + (to - from) * ease(x);
    if (x < 1) requestAnimationFrame(step); else { room.classList.remove("panning"); arrive(i); }
  })(start);
}
const nearest = () => { const mid = room.scrollLeft + room.clientWidth / 2, off = (c) => Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid); return all.reduce((best, c, k) => (off(c) < off(all[best]) ? k : best), 0); };

room.addEventListener("scroll", () => { if (!room.classList.contains("panning")) arrive(nearest()); }, { passive: true });
for (const e of ["wheel", "touchstart"]) room.addEventListener(e, () => { if (room.classList.contains("panning")) { move++; room.classList.remove("panning"); } }, { passive: true });   // a hand on the row takes over
all.forEach((c, i) => {
  $("button.opener", c)?.addEventListener("click", () => { if (i !== here) return; room.classList.remove("still"); void c.offsetWidth; open(c); }); $(".shut", c).addEventListener("click", () => shut(c));
  c.addEventListener("click", (e) => { if (i !== here) { e.preventDefault(); e.stopPropagation(); pan(i); } }, true);
  c.addEventListener("focusin", (e) => { if (i !== here && e.target.matches(":focus-visible")) pan(i); });
});
$("#prev").addEventListener("click", () => pan(here - 1)); $("#next").addEventListener("click", () => pan(here + 1));
addEventListener("resize", () => pan(here, true));
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") { pan(here + (e.key === "ArrowLeft" ? -1 : 1)); e.preventDefault(); } else if (e.key === "Escape") shut(all[here]);
});

// Arriving: at an open cabinet if the address names one, or a model in one; otherwise at the first to show.
function begin() {
  const want = decodeURIComponent(location.hash.slice(1)), model = want ? all.map((c) => $(`a.place[data-model="${CSS.escape(want)}"]`, c)).find(Boolean) : null;
  const named = model ? model.closest(".cabinet") : all.find((c) => want && c.dataset.cabinet === want), c = named ?? all.find((x) => x.dataset.start) ?? all[0];
  room.classList.add("still"); pan(all.indexOf(c), true); if (named) open(named, model ?? undefined);
  requestAnimationFrame(() => requestAnimationFrame(() => room.classList.remove("still")));
}
addEventListener("hashchange", begin); begin();
