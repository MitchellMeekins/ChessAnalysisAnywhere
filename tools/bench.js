import { validateCompletedPgn } from "../scripts/pgn.js";
const pgn = "1.e4 {[%clk 0:03:00]} e5 (1...c5) 2.Nf3 Nc6 1-0";
function report(label, values) {
  values.sort((a, b) => a - b);
  console.log(
    label,
    values.length,
    "p50",
    values[Math.ceil(values.length * 0.5) - 1],
    "p95",
    values[Math.ceil(values.length * 0.95) - 1],
    "ms",
  );
}
const samples = [];
for (let i = 0; i < 1100; i++) {
  const start = performance.now();
  validateCompletedPgn(pgn);
  if (i >= 100) samples.push(performance.now() - start);
}
report("parse", samples);
let data = {},
  posts = 0;
globalThis.chrome = {
  storage: {
    local: {
      get: async () => structuredClone(data),
      set: async (x) => Object.assign(data, structuredClone(x)),
    },
    session: { get: async () => ({}) },
  },
  tabs: { create: async () => {} },
};
globalThis.fetch = async () => {
  posts++;
  return Response.json({ id: "abcdefgh", url: "https://lichess.org/abcdefgh" });
};
const { transfer } = await import("../scripts/journal.js");
const source = { key: "sample", read: () => ({ pgn }), verify: async () => {} };
const cold = [],
  warm = [];
for (let i = 0; i < 110; i++) {
  data = {};
  for (const list of [cold, warm]) {
    const start = performance.now();
    await transfer(source, {});
    if (i >= 10) list.push(performance.now() - start);
  }
}
report("mock transfer", cold);
report("source hit", warm);
console.log(posts, "POSTs including warmup");

console.log("Node process peak RSS KiB", process.resourceUsage().maxRSS);
