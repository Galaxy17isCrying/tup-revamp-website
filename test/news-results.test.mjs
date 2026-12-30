import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import yaml from "js-yaml";

const news = yaml.load(readFileSync(new URL("../data/news.yml", import.meta.url), "utf8"));
const article = news.find((item) => item.url === "/news/six-university-league-results-dec-2026.html");

test("the Dec. 23–26 match roundup includes its supplied graphic and six results", () => {
  assert.ok(article);
  assert.equal(article.standingsTable, true);
  assert.match(article.body[0], /Coding University beat Windmere Polytechnic 6–3/);
  assert.match(article.body[0], /Goldcrest Institute.*1–0/);
  assert.match(article.body[1], /Silverport University.*3–3/);
  assert.match(article.body[1], /Brightwater Polytechnic.*5–3/);
  assert.match(article.body[2], /Greenfield Polytechnic.*6–5/);
  assert.match(article.body[2], /Frostmere University.*3–2/);
  assert.ok(existsSync(new URL("../frontend/images/matchweek-results-dec-2026.png", import.meta.url)));
});
