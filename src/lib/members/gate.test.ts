import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseOutcome, isMembersRoute } from "./gate.ts";

const signIn = { do: "refuse", message: "Sign in to see this page." };
const adminsOnly = { do: "refuse", message: "Only admins can see this page." };
const notListed = { do: "refuse", message: "You aren't on our members list." };
const carryOn = { do: "continue" };
const noAccessPage = { do: "show-no-access-page" };

const outcomes = [
  ["allow", "GET", carryOn],
  ["allow", "HEAD", carryOn],
  ["allow", "POST", carryOn],
  ["allow", "PUT", carryOn],
  ["not-signed-in", "GET", signIn],
  ["not-signed-in", "HEAD", signIn],
  ["not-signed-in", "POST", signIn],
  ["not-signed-in", "PUT", signIn],
  ["not-a-member", "GET", noAccessPage],
  ["not-a-member", "HEAD", noAccessPage],
  ["not-a-member", "POST", notListed],
  ["not-a-member", "PUT", notListed],
  ["not-an-admin", "GET", adminsOnly],
  ["not-an-admin", "HEAD", adminsOnly],
  ["not-an-admin", "POST", adminsOnly],
  ["not-an-admin", "PUT", adminsOnly],
] as const;

for (const [decision, method, expected] of outcomes) {
  test(`chooseOutcome: ${decision}, ${method} is ${expected.do}`, () => {
    assert.deepEqual(
      chooseOutcome({ decision, method, routePattern: "/members" }),
      expected,
    );
  });
}

test("chooseOutcome: an unknown decision is refused", () => {
  const decision = "something-new" as "allow";
  assert.deepEqual(
    chooseOutcome({ decision, method: "GET", routePattern: "/members" }),
    signIn,
  );
});

test("chooseOutcome: the no-access page sends members to the members' area", () => {
  const request = { method: "GET", routePattern: "/members/no-access" };
  assert.deepEqual(chooseOutcome({ decision: "allow", ...request }), {
    do: "go-to-members",
  });
  assert.deepEqual(
    chooseOutcome({ decision: "not-a-member", ...request }),
    noAccessPage,
  );
});

test("isMembersRoute: covers /members and everything below it only", () => {
  assert.equal(isMembersRoute("/members"), true);
  assert.equal(isMembersRoute("/members/songs/[id]"), true);
  assert.equal(isMembersRoute("/membership"), false);
  assert.equal(isMembersRoute("/"), false);
});
