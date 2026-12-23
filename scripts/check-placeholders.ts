// Run by CI only: local builds work with the made-up settings.
import { readFileSync } from "node:fs";
import { findPlaceholders } from "../src/lib/build-checks.ts";

const names = findPlaceholders(readFileSync("wrangler.jsonc", "utf8"));

if (names.length > 0) {
  console.error(
    `Don't merge yet: wrangler.jsonc still has made-up values for ${names.join(", ")}.`,
  );
  process.exitCode = 1;
}
