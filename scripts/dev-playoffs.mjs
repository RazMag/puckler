// `npm run dev:playoffs`: `next dev` on the playoff mock (see mocks/playoffs/README.md),
// with its own crew in mocks/playoffs/data, seeded from mocks/playoffs/crew.json on first run.
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";

const dataDir = "mocks/playoffs/data";
mkdirSync(dataDir, { recursive: true });
if (!existsSync(`${dataDir}/crew.json`)) copyFileSync("mocks/playoffs/crew.json", `${dataDir}/crew.json`);

const child = spawn("next", ["dev", ...process.argv.slice(2)], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, PUCKLER_PLAYOFF_MOCK: "1", DATA_DIR: dataDir, PORT: process.env.PORT ?? "3020" },
});
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
