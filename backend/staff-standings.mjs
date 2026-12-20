import express from "express";
import { loadStandings, saveStandings, StandingsValidationError } from "./services/standings-service.mjs";

export function staffStandingsRouter(auth, recordAudit) {
  const router = express.Router();
  const staffAuth = auth("registrar", "uitc");

  router.get("/", staffAuth, (_request, response) => {
    response.json(loadStandings());
  });

  router.put("/", staffAuth, async (request, response) => {
    try {
      const standings = await saveStandings(request.body?.standings);
      recordAudit(request.user, "standings_updated", `${standings.length} universities`);
      response.json({ standings });
    } catch (error) {
      if (error instanceof StandingsValidationError) {
        return response.status(400).json({ error: error.message });
      }
      throw error;
    }
  });

  return router;
}
