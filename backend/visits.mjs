import express from "express";
import { loadContent } from "./services/content-service.mjs";

// No IPs or cookies: the browser says whether this is its first visit today. Counts can be faked, so treat them as estimates.
const PAGES = ["/", "/student-access.html", "/applicant-access.html", "/library.html", "/library-book.html", "/college.html"];
const manilaDay = (at = Date.now()) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

export function pageKey(path, college, content = loadContent().data) {
  if (path === "/college.html" && content.colleges.some((c) => c.code === college)) return college;
  if (PAGES.includes(path)) return path;
  return content.news.some((item) => item.url === path) ? "news" : null;
}

export function visitRouter(pool) {
  const router = express.Router();
  router.post("/", async (request, response) => {
    const { path, college, firstToday } = request.body || {};
    const page = typeof path === "string" ? pageKey(path, college) : null;
    if (page) {
      const visitor = firstToday === true ? 1 : 0;
      await pool.execute(
        "INSERT INTO site_visits (day, page, views, visitors) VALUES (?, ?, 1, ?) ON DUPLICATE KEY UPDATE views = views + 1, visitors = visitors + ?",
        [manilaDay(), page, visitor, visitor],
      );
    }
    response.status(204).end();
  });
  return router;
}

export function staffVisitsRouter(pool, auth) {
  const router = express.Router();
  router.get("/", auth("registrar", "uitc"), async (_request, response) => {
    const since = manilaDay(Date.now() - 29 * 86400000);
    const [days] = await pool.execute("SELECT day, SUM(views) AS views, SUM(visitors) AS visitors FROM site_visits WHERE day >= ? GROUP BY day ORDER BY day", [since]);
    const [pages] = await pool.execute("SELECT page, SUM(views) AS views FROM site_visits WHERE day >= ? GROUP BY page ORDER BY views DESC", [since]);
    const numbers = (row) => ({ ...row, views: Number(row.views), visitors: Number(row.visitors ?? 0) });
    response.json({ days: days.map(numbers), pages: pages.map(numbers) });
  });
  return router;
}
