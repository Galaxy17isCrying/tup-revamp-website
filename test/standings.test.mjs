import assert from "node:assert/strict";
import test from "node:test";
import { loadStandings, StandingsValidationError, validateStandings } from "../backend/services/standings-service.mjs";

test("the published table includes the six supplied fixtures", () => {
  const teams = loadStandings();
  assert.equal(teams.length, 30);
  assert.deepEqual(
    [teams[0].name, teams[0].played, teams[0].wins, teams[0].draws, teams[0].losses, teams[0].points],
    ["Coding University", 11, 11, 0, 0, 33],
  );
  assert.ok(teams.every((team) => [10, 11].includes(team.played) && team.wins + team.draws + team.losses === team.played));
  assert.ok(teams.every((team) => team.logo.startsWith("/images/team-")));

  const updatedRecords = new Map([
    ["Windmere Polytechnic", [11, 4, 2, 5, 14]],
    ["Coding University", [11, 11, 0, 0, 33]],
    ["Goldcrest Institute", [11, 1, 0, 10, 3]],
    ["Ironvale University", [11, 4, 4, 3, 16]],
    ["Silverport University", [11, 0, 3, 8, 3]],
    ["Mooncrest University", [11, 4, 5, 2, 17]],
    ["Brightwater Polytechnic", [11, 3, 4, 4, 13]],
    ["Obsidian Coast University", [11, 8, 2, 1, 26]],
    ["Crystal Ridge Institute", [11, 2, 0, 9, 6]],
    ["Greenfield Polytechnic", [11, 1, 2, 8, 5]],
    ["Silverpine University", [11, 6, 2, 3, 20]],
    ["Frostmere University", [11, 3, 4, 4, 13]],
  ]);
  for (const team of teams.filter((entry) => updatedRecords.has(entry.name))) {
    assert.deepEqual(
      [team.played, team.wins, team.draws, team.losses, team.points],
      updatedRecords.get(team.name),
      team.name,
    );
  }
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
