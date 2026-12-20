import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import yaml from "js-yaml";

const news = yaml.load(readFileSync(new URL("../data/news.yml", import.meta.url), "utf8"));
const article = news.find((item) => item.url === "/news/coding-university-liga-fa-cup-semi-final-brightwater.html");

test("the Liga F.A. Cup report matches the supplied result and includes player quotes", () => {
  assert.ok(article);
  assert.match(article.body[0], /2-0 victory/);
  assert.match(article.body[0], /5-3 on aggregate/);
  assert.match(article.body[0], /56th and 67th minutes/);
  assert.equal(article.quotes.length, 2);
  assert.ok(article.quotes.every((quote) => quote.team === "Coding University"));
  assert.ok(existsSync(new URL("../frontend/images/coding-university-liga-fa-cup-brightwater.png", import.meta.url)));
});

test("the current-leg bracket is shown at the bottom of the report", () => {
  assert.equal(article.formationImage, "coding-university-liga-fa-cup-current-bracket.png");
  assert.match(article.formationImageCaption, /current leg/i);
  assert.ok(existsSync(new URL(`../frontend/images/${article.formationImage}`, import.meta.url)));
});
