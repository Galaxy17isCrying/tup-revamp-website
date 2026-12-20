import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import yaml from "js-yaml";

const news = yaml.load(readFileSync(new URL("../data/news.yml", import.meta.url), "utf8"));
const article = news.find((item) => item.url === "/news/coding-university-premier-cup-history-anniversary.html");

test("the cup anniversary feature includes its 50-paragraph story and 20 facts", () => {
  assert.ok(article);
  assert.equal(article.body.length, 50);
  assert.equal(article.funFacts.length, 20);
  assert.match(article.title, /fourpeat/i);
  assert.ok(existsSync(new URL("../frontend/images/premier-liga-cup-history.png", import.meta.url)));
});
