import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";

const serviceDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(serviceDirectory, "..", "..");
const standingsFile = path.join(projectRoot, "data", "standings.yml");
const logoPathPattern = /^\/images\/[A-Za-z0-9._-]+\.(?:png|svg|jpe?g|webp)$/i;

export class StandingsValidationError extends Error {}

export function validateStandings(teams) {
  if (!Array.isArray(teams) || teams.length < 1 || teams.length > 30) {
    throw new StandingsValidationError("Standings must contain between 1 and 30 universities.");
  }

  const names = new Set();
  return teams.map((team, index) => {
    if (!team || typeof team !== "object" || Array.isArray(team)) {
      throw new StandingsValidationError(`University ${index + 1} must be an object.`);
    }
    const name = typeof team.name === "string" ? team.name.trim() : "";
    if (name.length < 2 || name.length > 80) {
      throw new StandingsValidationError(`University ${index + 1} needs a name between 2 and 80 characters.`);
    }
    const normalizedName = name.toLocaleLowerCase();
    if (names.has(normalizedName)) {
      throw new StandingsValidationError(`University name "${name}" is repeated.`);
    }
    names.add(normalizedName);

    const logo = typeof team.logo === "string" ? team.logo.trim() : "";
    if (logo && !logoPathPattern.test(logo)) {
      throw new StandingsValidationError(`University ${index + 1} logo must be an image path under /images/.`);
    }
    for (const field of ["wins", "draws", "losses"]) {
      if (!Number.isSafeInteger(team[field]) || team[field] < 0 || team[field] > 999) {
        throw new StandingsValidationError(`University ${index + 1} ${field} must be a whole number from 0 to 999.`);
      }
    }

    const played = team.wins + team.draws + team.losses;
    return {
      name,
      logo,
      played,
      wins: team.wins,
      draws: team.draws,
      losses: team.losses,
      points: team.wins * 3 + team.draws,
    };
  });
}

export function loadStandings() {
  const teams = yaml.load(fs.readFileSync(standingsFile, "utf8"));
  return validateStandings(teams);
}

export async function saveStandings(teams) {
  const normalized = validateStandings(teams);
  const temporaryFile = `${standingsFile}.${process.pid}.${randomUUID()}.tmp`;
  await fsPromises.writeFile(temporaryFile, yaml.dump(normalized, { noRefs: true, lineWidth: -1 }), {
    encoding: "utf8",
    flag: "wx",
  });
  try {
    await fsPromises.rename(temporaryFile, standingsFile);
  } catch (error) {
    try {
      await fsPromises.unlink(temporaryFile);
    } catch (cleanupError) {
      if (cleanupError.code !== "ENOENT") console.error("Could not remove temporary standings file:", cleanupError);
    }
    throw error;
  }
  return normalized;
}
