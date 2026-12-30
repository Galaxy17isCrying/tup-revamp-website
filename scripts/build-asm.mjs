import { readFileSync, writeFileSync } from "node:fs";
import wabtInit from "wabt";

const wabt = await wabtInit();
const source = readFileSync(new URL("../backend/asm/ratings.wat", import.meta.url), "utf8");
writeFileSync(new URL("../backend/asm/ratings.wasm", import.meta.url), wabt.parseWat("ratings.wat", source).toBinary({}).buffer);
