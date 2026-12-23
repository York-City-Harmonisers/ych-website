import { test } from "node:test";
import assert from "node:assert/strict";
import { findBuildProblems, findPlaceholders } from "./build-checks.ts";

const cleanBuild = {
  publicNames: ["index.html", "about", "membership", "our-members.jpg"],
  serverScripts: [{ path: "dist/server/entry.mjs", text: "export {}" }],
};

test("findBuildProblems: nothing wrong with an ordinary build", () => {
  assert.deepEqual(findBuildProblems(cleanBuild), []);
});

for (const name of ["members", "Members", "MEMBERS", "members.pdf"]) {
  test(`findBuildProblems: ${name} must not be public`, () => {
    const problems = findBuildProblems({ ...cleanBuild, publicNames: [name] });
    assert.equal(problems.length, 1);
    assert.match(problems[0], new RegExp(`dist/client/${name} `));
  });
}

test("findBuildProblems: the development sign-in must not be built", () => {
  const problems = findBuildProblems({
    ...cleanBuild,
    serverScripts: [
      { path: "dist/server/a.mjs", text: "env.DEV_MEMBER_EMAIL" },
      { path: "dist/server/b.mjs", text: "" },
    ],
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^dist\/server\/a\.mjs /);
});

test("findPlaceholders: names each setting that isn't real yet", () => {
  assert.deepEqual(
    findPlaceholders(`{
      "database_id": "00000000-0000-0000-0000-000000000000",
      "ACCESS_ISSUER": "https://example.cloudflareaccess.com",
      "ACCESS_AUD": "replace-with-the-access-application-aud"
    }`),
    ["database_id", "ACCESS_ISSUER", "ACCESS_AUD"],
  );
});

test("findPlaceholders: none left once the settings are real", () => {
  assert.deepEqual(
    findPlaceholders(`{
      "database_id": "3f0c1f5e-8a55-4c3b-9d53-0a4be1f7c001",
      "ACCESS_ISSUER": "https://a-choir.cloudflareaccess.com",
      "ACCESS_AUD": "4714c1358e65fe4b408ad6d432a5f878"
    }`),
    [],
  );
});
