// Who is who in a given month, worked out once from who employs whom.
// kind: 1 unemployed, 2 worker, 3 capitalist. staff: how many workers each actor has.
export function state(run, t) {
  if (!run.states.has(t)) {
    const e = run.employer[t], staff = new Array(run.n).fill(0);
    for (const b of e) if (b) staff[b - 1]++;
    run.states.set(t, { kind: e.map((b, k) => (b ? 2 : staff[k] ? 3 : 1)), staff, employer: e, money: run.money[t] });
  }
  return run.states.get(t);
}
// The share of all actors' money held by one class.
export function share(now, kind) { let part = 0, all = 0; now.money.forEach((m, k) => { all += m; if (now.kind[k] === kind) part += m; }); return all ? part / all : 0; }
export function giniOf(money) { const x = [...money].sort((a, b) => a - b), n = x.length; let sum = 0, rank = 0; x.forEach((v, k) => { sum += v; rank += (k + 1) * v; }); return sum ? (2 * rank) / (n * sum) - (n + 1) / n : 0; }
