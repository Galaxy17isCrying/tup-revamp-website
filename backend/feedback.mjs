import express from "express";
import { summarize, validStars } from "./asm/ratings.mjs";
import { feedbackRateLimit } from "./middleware/rate-limits.mjs";
import { loadContent } from "./services/content-service.mjs";

const areas = () => [...loadContent().data.colleges.map((c) => c.code), "LIBRARY"];

// Public and anonymous: no sign-in, no personal data stored.
export function feedbackRouter(pool, limit = feedbackRateLimit) {
  const router = express.Router();
  router.post("/", limit, async (request, response) => {
    const { area, stars, comment = "" } = request.body || {};
    if (!areas().includes(area) || !validStars(stars) || typeof comment !== "string" || comment.length > 500) {
      return response.status(400).json({ error: "Choose 1 to 5 stars and keep the comment under 500 characters." });
    }
    await pool.execute("INSERT INTO feedback (area, stars, comment) VALUES (?, ?, ?)", [area, stars, comment.trim()]);
    response.status(201).json({ ok: true });
  });
  return router;
}

export function staffFeedbackRouter(pool, auth) {
  const router = express.Router();
  router.get("/", auth("registrar", "uitc"), async (_request, response) => {
    const [counts] = await pool.execute("SELECT area, stars, COUNT(*) AS n FROM feedback GROUP BY area, stars");
    const [latest] = await pool.execute("SELECT id, area, stars, comment, created_at FROM feedback ORDER BY id DESC LIMIT 200");
    response.json({ summary: summarize(counts), latest });
  });
  return router;
}
