import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import express from "express";
import wabtInit from "wabt";
import { summarize, validStars } from "../backend/asm/ratings.mjs";
import { feedbackRouter, staffFeedbackRouter } from "../backend/feedback.mjs";

test("asm layer: compiled wasm matches the source", async () => {
  const wabt = await wabtInit();
  const built = wabt.parseWat("r.wat", readFileSync("backend/asm/ratings.wat", "utf8")).toBinary({}).buffer;
  assert.deepEqual(Buffer.from(built), readFileSync("backend/asm/ratings.wasm"));
});

test("asm layer: validation and averages", () => {
  for (const ok of [1, 5]) assert.equal(validStars(ok), true);
  for (const bad of [0, 6, -1, 1.5, "3", null, 2 ** 32 + 1]) assert.equal(validStars(bad), false);
  assert.deepEqual(summarize([{ area: "COE", stars: 5, n: 2 }, { area: "COE", stars: 4, n: 1 }]),
    [{ area: "COE", counts: [0, 0, 0, 1, 2], total: 3, average: 4.67 }]);
});

test("route layer: saves valid ratings, rejects bad ones, staff reads are role-gated", async () => {
  const calls = [];
  const pool = { execute: async (sql, args) => { calls.push([sql, args]); return [[]]; } };
  const app = express();
  app.use(express.json());
  app.use("/f", feedbackRouter(pool, (_q, _s, next) => next()));
  app.use("/s", staffFeedbackRouter(pool, (...roles) => (_q, res) => res.status(403).json({ roles })));
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const post = (body) => fetch(`${base}/f`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    assert.equal((await post({ area: "LIBRARY", stars: 4, comment: "x'; DROP TABLE feedback;--" })).status, 201);
    assert.equal(calls[0][0].includes("DROP"), false);
    for (const body of [{ area: "NOPE", stars: 4 }, { area: "COE", stars: 9 }, { area: "COE", stars: 3, comment: "a".repeat(501) }]) {
      assert.equal((await post(body)).status, 400);
    }
    assert.equal(calls.length, 1);
    assert.deepEqual(await (await fetch(`${base}/s`)).json(), { roles: ["registrar", "uitc"] });
  } finally {
    server.close();
  }
});

const python = ["python3", "python"].find((cmd) => spawnSync(cmd, ["--version"]).status === 0);

test("python SQL guard: backend is clean and a planted injection is caught", { skip: !python && "Python not installed" }, () => {
  assert.equal(spawnSync(python, ["scripts/sql_guard.py", "backend"]).status, 0);
  const dir = mkdtempSync(path.join(tmpdir(), "guard-"));
  try {
    writeFileSync(path.join(dir, "bad.mjs"), "db.query(`SELECT * FROM t WHERE id = ${request.query.id}`);");
    assert.equal(spawnSync(python, ["scripts/sql_guard.py", dir]).status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("visits: only known pages are counted", async () => {
  const { pageKey } = await import("../backend/visits.mjs");
  const content = { colleges: [{ code: "COE" }], news: [{ url: "/news/a.html" }] };
  assert.equal(pageKey("/college.html", "COE", content), "COE");
  assert.equal(pageKey("/news/a.html", null, content), "news");
  assert.equal(pageKey("/anything-else", null, content), null);
});
