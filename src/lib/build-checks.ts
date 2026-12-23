// Checks that stop a build or a merge that would weaken the members' area.
// Run by scripts/check-build.ts and scripts/check-placeholders.ts.

/** What is wrong with a finished build. An empty list means nothing is. */
export function findBuildProblems({
  publicNames,
  serverScripts,
}: {
  /** The names at the top of dist/client. */
  publicNames: string[];
  serverScripts: { path: string; text: string }[];
}): string[] {
  const exposed = publicNames
    .filter((name) => /^members(\.|$)/i.test(name))
    .map(
      (name) =>
        `dist/client/${name} would be open to everyone. Don't put members' files in public/.`,
    );
  const shortcuts = serverScripts
    .filter(({ text }) => text.includes("DEV_MEMBER_EMAIL"))
    .map(
      ({ path }) =>
        `${path} contains the development sign-in (DEV_MEMBER_EMAIL), which must never go live.`,
    );
  return [...exposed, ...shortcuts];
}

const placeholders = {
  database_id: "00000000-0000-0000-0000-000000000000",
  ACCESS_ISSUER: "https://example.cloudflareaccess.com",
  ACCESS_AUD: "replace-with-the-access-application-aud",
};

/** The settings in wrangler.jsonc that still have their made-up values. */
export function findPlaceholders(config: string): string[] {
  return Object.entries(placeholders)
    .filter(([, value]) => config.includes(value))
    .map(([name]) => name);
}
