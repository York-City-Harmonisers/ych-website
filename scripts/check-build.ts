// Runs at the end of `npm run build`, so Cloudflare's build is checked too.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findBuildProblems } from "../src/lib/build-checks.ts";

const problems = findBuildProblems({
  publicNames: readdirSync("dist/client"),
  serverScripts: readdirSync("dist/server", {
    recursive: true,
    encoding: "utf8",
  })
    .filter((path) => /\.m?js$/.test(path))
    .map((path) => join("dist/server", path))
    .map((path) => ({ path, text: readFileSync(path, "utf8") })),
});

for (const problem of problems) console.error(`Build refused: ${problem}`);
if (problems.length > 0) process.exitCode = 1;
