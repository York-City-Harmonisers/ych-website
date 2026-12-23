import { test } from "node:test";
import assert from "node:assert/strict";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import {
  decideAccess,
  errorLabel,
  isSameOrigin,
  normaliseEmail,
  verifyAccessToken,
} from "./identity.ts";

const issuer = "https://example.cloudflareaccess.com";
const audience = "example-audience";

const signer = await generateKeyPair("RS256");
const stranger = await generateKeyPair("RS256");
const keys = createLocalJWKSet({ keys: [await exportJWK(signer.publicKey)] });
const options = { issuer, audience, keys };

const now = () => Math.floor(Date.now() / 1000);

function sign(
  claims: Record<string, unknown> = {},
  { key = signer.privateKey, alg = "RS256" } = {},
) {
  // A claim set to undefined is left out of the token.
  return new SignJWT({
    email: "Sam@Example.com",
    iss: issuer,
    aud: audience,
    exp: now() + 60,
    ...claims,
  })
    .setProtectedHeader({ alg })
    .sign(key);
}

test("normaliseEmail trims and lower-cases", () => {
  assert.equal(normaliseEmail("  Sam@Example.COM "), "sam@example.com");
});

test("verifyAccessToken: a valid token gives the normalised email", async () => {
  assert.equal(
    await verifyAccessToken(await sign(), options),
    "sam@example.com",
  );
});

const rejected: [string, () => string | null | Promise<string>][] = [
  ["no token", () => null],
  ["text that is not a token", () => "not-a-token"],
  ["the wrong issuer", () => sign({ iss: "https://other.example.com" })],
  ["no issuer", () => sign({ iss: undefined })],
  ["the wrong audience", () => sign({ aud: "someone-else" })],
  ["no audience", () => sign({ aud: undefined })],
  ["an expired token", () => sign({ exp: now() - 60 })],
  ["no expiry", () => sign({ exp: undefined })],
  ["a different key", () => sign({}, { key: stranger.privateKey })],
  ["no email claim", () => sign({ email: undefined })],
  ["a blank email claim", () => sign({ email: "   " })],
  ["an email claim that is not text", () => sign({ email: 42 })],
];

for (const [name, token] of rejected) {
  test(`verifyAccessToken: null for ${name}`, async () => {
    assert.equal(await verifyAccessToken(await token(), options), null);
  });
}

test("verifyAccessToken: null for an algorithm other than RS256", async () => {
  const other = await generateKeyPair("PS256");
  const otherKeys = createLocalJWKSet({
    keys: [await exportJWK(other.publicKey)],
  });
  const token = await sign({}, { key: other.privateKey, alg: "PS256" });
  assert.equal(
    await verifyAccessToken(token, { issuer, audience, keys: otherKeys }),
    null,
  );
});

test("verifyAccessToken: null when the keys can't be fetched", async () => {
  const keys = async () => {
    throw new TypeError("fetch failed");
  };
  assert.equal(
    await verifyAccessToken(await sign(), { ...options, keys }),
    null,
  );
});

test("verifyAccessToken: logs why a token was refused, but not the token", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  await verifyAccessToken(await sign({ exp: now() - 60 }), options);
  assert.deepEqual(
    warn.mock.calls.map((call) => call.arguments),
    [["Access token refused:", "ERR_JWT_EXPIRED"]],
  );
});

for (const claim of ["iss", "aud"]) {
  test(`verifyAccessToken: logs that ${claim} was wrong, but not its value`, async (t) => {
    const warn = t.mock.method(console, "warn", () => {});
    await verifyAccessToken(await sign({ [claim]: "wrong-value" }), options);
    assert.deepEqual(
      warn.mock.calls.map((call) => call.arguments),
      [["Access token refused:", `ERR_JWT_CLAIM_VALIDATION_FAILED (${claim})`]],
    );
  });
}

test("errorLabel: gives a code or name, never the message", () => {
  const coded = Object.assign(new Error("sam@example.com"), { code: "E_CODE" });
  assert.equal(errorLabel(coded), "E_CODE");
  assert.equal(errorLabel(new TypeError("sam@example.com")), "TypeError");
  assert.equal(errorLabel("sam@example.com"), "unknown error");
});

// An unset environment variable must not switch a check off.
for (const missing of ["issuer", "audience"] as const) {
  for (const value of [undefined, ""]) {
    test(`verifyAccessToken: null when the ${missing} setting is ${JSON.stringify(value)}`, async () => {
      const broken = { ...options, [missing]: value as string };
      assert.equal(await verifyAccessToken(await sign(), broken), null);
    });
  }
}

const member = { email: "a@example.com", name: "A", isAdmin: false };
const admin = { ...member, isAdmin: true };

const decisions = [
  [null, null, "/members", "not-signed-in"],
  [null, admin, "/members", "not-signed-in"],
  ["a@example.com", null, "/members", "not-a-member"],
  ["a@example.com", null, "/members/admin/people", "not-a-member"],
  ["a@example.com", member, "/members", "allow"],
  ["a@example.com", member, "/members/admin", "not-an-admin"],
  ["a@example.com", member, "/members/admin/people", "not-an-admin"],
  ["a@example.com", member, "/members/admin/songs/[id]", "not-an-admin"],
  ["a@example.com", member, "/members/administration-notes", "allow"],
  ["a@example.com", admin, "/members/admin/people", "allow"],
] as const;

for (const [email, who, routePattern, expected] of decisions) {
  const role = who === null ? "no member" : who.isAdmin ? "admin" : "member";
  test(`decideAccess: ${email}, ${role}, ${routePattern} is ${expected}`, () => {
    assert.equal(decideAccess({ email, member: who, routePattern }), expected);
  });
}

const site = "https://yorkcityharmonisers.com";

test("isSameOrigin: reading needs no origin", () => {
  assert.equal(isSameOrigin("GET", null, site), true);
  assert.equal(isSameOrigin("HEAD", null, site), true);
});

test("isSameOrigin: other methods need the site's own origin", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
    assert.equal(isSameOrigin(method, site, site), true, method);
    assert.equal(
      isSameOrigin(method, "https://evil.test", site),
      false,
      method,
    );
    assert.equal(isSameOrigin(method, null, site), false, method);
    assert.equal(isSameOrigin(method, "null", site), false, method);
  }
});
