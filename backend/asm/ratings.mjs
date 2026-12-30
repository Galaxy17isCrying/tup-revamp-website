// JS boundary for ratings.wat. wasm silently truncates 1.5 to 1, so integers are checked here.
import { readFileSync } from "node:fs";

const { exports } = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL("./ratings.wasm", import.meta.url))));

export const validStars = (stars) => Number.isInteger(stars) && stars >= -2147483648 && stars <= 2147483647 && exports.valid(stars) === 1;

export function summarize(rows) {
  const byArea = new Map();
  for (const { area, stars, n } of rows) {
    if (!byArea.has(area)) byArea.set(area, [0, 0, 0, 0, 0]);
    byArea.get(area)[stars - 1] = Number(n);
  }
  return [...byArea].map(([area, counts]) => ({
    area, counts, total: counts.reduce((a, b) => a + b, 0), average: exports.average_x100(...counts) / 100,
  }));
}
