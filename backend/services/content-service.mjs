import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";

const serviceDirectory = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(serviceDirectory, "..", "..");

const dataDirectory = path.join(projectRoot, "data");
const read = (name) => yaml.load(fs.readFileSync(path.join(dataDirectory, `${name}.yml`), "utf8"));

export const currentTerm = () => read("term");

export function loadContent() {
  const data = Object.fromEntries(
    fs.readdirSync(dataDirectory)
      .filter((file) => file.endsWith(".yml"))
      .map((file) => [
        file.slice(0, -4),
        yaml.load(fs.readFileSync(path.join(dataDirectory, file), "utf8")),
      ])
  );

  return { data };
}
