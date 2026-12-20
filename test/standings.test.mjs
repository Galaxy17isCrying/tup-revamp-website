import assert from "node:assert/strict";
import test from "node:test";
import { loadStandings, StandingsValidationError, validateStandings } from "../backend/services/standings-service.mjs";

test("the published table has the requested perfect record", () => {
  const teams = loadStandings();
  assert.equal(teams.length, 30);
  assert.deepEqual(
    [teams[0].name, teams[0].played, teams[0].wins, teams[0].draws, teams[0].losses, teams[0].points],
    ["Coding University", 10, 10, 0, 0, 30],
  );
  assert.ok(teams.every((team) => team.played === 10 && team.wins + team.draws + team.losses === 10));
  assert.ok(teams.every((team) => team.logo.startsWith("/images/team-")));
});

test("standings derive played matches and points from results", () => {
  const [team] = validateStandings([
    { name: "Coding University", logo: "/images/crest.png", wins: 10, draws: 0, losses: 0 },
  ]);
  assert.deepEqual(team, {
    name: "Coding University",
    logo: "/images/crest.png",
    played: 10,
    wins: 10,
    draws: 0,
    losses: 0,
    points: 30,
  });
});

test("standings reject duplicate university names", () => {
  assert.throws(
    () => validateStandings([
      { name: "Coding University", logo: "", wins: 0, draws: 0, losses: 0 },
      { name: "coding university", logo: "", wins: 0, draws: 0, losses: 0 },
    ]),
    StandingsValidationError,
  );
});

test("standings reject logo paths outside the local images directory", () => {
  assert.throws(
    () => validateStandings([
      { name: "Coding University", logo: "../private/crest.png", wins: 0, draws: 0, losses: 0 },
    ]),
    StandingsValidationError,
  );
});
