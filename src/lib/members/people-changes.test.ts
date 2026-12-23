import test from "node:test";
import assert from "node:assert/strict";
import { applyChange, describeResult } from "./people-changes.ts";
import {
  addMember,
  findMember,
  listMembers,
  setAdmin,
  type Db,
} from "./people.ts";
import { createTestDb } from "./test-db.ts";

const alex = "alex@example.com";
const sam = "sam@example.com";

/** Alex, an admin, and Sam, who isn't. */
async function setUp({ syncWorks = true } = {}) {
  const db = createTestDb();
  await addMember(db, { email: alex, name: "Alex" });
  await setAdmin(db, alex, true);
  await addMember(db, { email: sam, name: "Sam" });
  const synced: string[][] = [];
  const submit = (fields: Record<string, string>, target: Db = db) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    return applyChange(target, form, async (emails) => {
      synced.push(emails);
      return syncWorks;
    });
  };
  return { db, synced, submit };
}

const bo = { action: "add", name: "Bo", email: "Bo@Example.com" };

test("adding someone saves them, then syncs the whole list", async () => {
  const { db, synced, submit } = await setUp();
  assert.equal(await submit(bo), "added");
  assert.equal((await findMember(db, "bo@example.com"))?.name, "Bo");
  assert.deepEqual(synced, [[alex, "bo@example.com", sam]]);
});

test("removing someone syncs the list without them", async () => {
  const { db, synced, submit } = await setUp();
  assert.equal(await submit({ action: "remove", email: sam }), "saved");
  assert.equal(await findMember(db, sam), null);
  assert.deepEqual(synced, [[alex]]);
});

test("making and unmaking an admin saves, then syncs", async () => {
  const { db, synced, submit } = await setUp();
  assert.equal(await submit({ action: "make-admin", email: sam }), "saved");
  assert.equal((await findMember(db, sam))?.isAdmin, true);
  assert.equal(await submit({ action: "remove-admin", email: sam }), "saved");
  assert.equal((await findMember(db, sam))?.isAdmin, false);
  assert.equal(synced.length, 2);
});

test("trying again syncs without changing anyone", async () => {
  const { db, synced, submit } = await setUp();
  const before = await listMembers(db);
  assert.equal(await submit({ action: "sync" }), "saved");
  assert.deepEqual(await listMembers(db), before);
  assert.deepEqual(synced, [[alex, sam]]);
});

test("trying again after adding someone still counts as adding them", async () => {
  const { submit } = await setUp();
  assert.equal(await submit({ action: "sync", after: "added" }), "added");
});

test("the change is kept when the sync fails", async () => {
  const { db, submit } = await setUp({ syncWorks: false });
  assert.equal(await submit(bo), "added-not-synced");
  assert.equal(
    await submit({ action: "sync", after: "added" }),
    "added-not-synced",
  );
  assert.equal(
    await submit({ action: "remove", email: sam }),
    "saved-not-synced",
  );
  assert.equal(await submit({ action: "sync" }), "saved-not-synced");
  const names = (await listMembers(db)).map((member) => member.name);
  assert.deepEqual(names, ["Alex", "Bo"]);
});

// Without this the admin would see an error page, with no way to try again.
test("a failure to read the list back counts as a failed sync", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const { db, synced, submit } = await setUp();
  const broken: Db = {
    ...db,
    prepare(sql) {
      if (sql.includes("ORDER BY")) throw new Error(`no ${sam}`);
      return db.prepare(sql);
    },
  };
  assert.equal(
    await submit({ action: "remove", email: sam }, broken),
    "saved-not-synced",
  );
  assert.equal(synced.length, 0);
  assert.deepEqual(
    log.mock.calls.map((call) => call.arguments),
    [["Members list not read back:", "Error"]],
  );
});

// The person may have been added a moment ago by a request that was cut short.
test("adding someone already there syncs the list", async () => {
  const { db, synced, submit } = await setUp();
  const before = await listMembers(db);
  const again = { action: "add", name: "Other", email: "SAM@example.com" };
  assert.equal(await submit(again), "exists");
  assert.deepEqual(await listMembers(db), before);
  assert.deepEqual(synced, [[alex, sam]]);
});

test("adding someone already there says when the sync fails", async () => {
  const { submit } = await setUp({ syncWorks: false });
  const again = { action: "add", name: "Sam", email: sam };
  assert.equal(await submit(again), "exists-not-synced");
});

/** Removes Sam, while someone else changes the list during each sync. */
async function removeDuringOtherChanges(answers: boolean[]) {
  const { db } = await setUp();
  const form = new FormData();
  form.set("action", "remove");
  form.set("email", sam);
  const synced: string[][] = [];
  const code = await applyChange(db, form, async (emails) => {
    synced.push(emails);
    const email = `new${synced.length}@example.com`;
    await addMember(db, { email, name: "New" });
    return answers[synced.length - 1];
  });
  return { code, synced };
}

test("syncs once more, and only once, if the list changed meanwhile", async () => {
  const { code, synced } = await removeDuringOtherChanges([true, true]);
  assert.equal(code, "saved");
  assert.deepEqual(synced, [[alex], [alex, "new1@example.com"]]);
});

test("a failed second sync counts as not synced", async () => {
  const { code, synced } = await removeDuringOtherChanges([true, false]);
  assert.equal(code, "saved-not-synced");
  assert.equal(synced.length, 2);
});

test("a failed first sync isn't followed by another", async () => {
  const { code, synced } = await removeDuringOtherChanges([false, true]);
  assert.equal(code, "saved-not-synced");
  assert.equal(synced.length, 1);
});

test("a failure to check the list after a sync counts as not synced", async (t) => {
  t.mock.method(console, "error", () => {});
  const { db, synced, submit } = await setUp();
  let reads = 0;
  const broken: Db = {
    ...db,
    prepare(sql) {
      if (sql.includes("ORDER BY") && ++reads === 2) throw new Error("no");
      return db.prepare(sql);
    },
  };
  assert.equal(
    await submit({ action: "remove", email: sam }, broken),
    "saved-not-synced",
  );
  assert.equal(synced.length, 1);
});

const refused: [string, Record<string, string>, string][] = [
  ["an email that isn't one", { ...bo, email: "nope" }, "invalid"],
  ["no name", { action: "add", email: "bo@example.com" }, "invalid"],
  ["removing the only admin", { action: "remove", email: alex }, "last-admin"],
  [
    "demoting the only admin",
    { action: "remove-admin", email: alex },
    "last-admin",
  ],
  [
    "removing someone who has gone",
    { action: "remove", email: "gone@example.com" },
    "not-found",
  ],
  ["removing nobody in particular", { action: "remove" }, "not-found"],
  ["an unknown action", { action: "delete-all", email: sam }, "unknown-action"],
  ["no action", {}, "unknown-action"],
];

for (const [name, fields, expected] of refused) {
  test(`changes nothing and doesn't sync for ${name}`, async () => {
    const { db, synced, submit } = await setUp();
    const before = await listMembers(db);
    assert.equal(await submit(fields), expected);
    assert.deepEqual(await listMembers(db), before);
    assert.equal(synced.length, 0);
  });
}

test("a file sent in place of text counts as blank", async () => {
  const form = new FormData();
  form.set("action", "add");
  form.set("name", "Bo");
  form.set("email", new Blob(["bo@example.com"]));
  assert.equal(
    await applyChange(createTestDb(), form, async () => true),
    "invalid",
  );
});

const messages = [
  ["saved", "Saved."],
  ["added", "Saved."],
  ["saved-not-synced", "Saved, but sign-in hasn't been updated."],
  ["added-not-synced", "Saved, but sign-in hasn't been updated."],
  ["last-admin", "This is the only admin. Make someone else an admin first."],
  ["exists", "That email address is already on the list."],
  [
    "exists-not-synced",
    "That email address is already on the list, but sign-in hasn't been updated.",
  ],
] as const;

for (const [code, message] of messages) {
  test(`describeResult: ${code}`, () => {
    const result = describeResult(code);
    assert.equal(result?.message, message);
    assert.equal(result?.canTryAgain, code.endsWith("-not-synced"));
    assert.equal(result?.wasAdded, code.startsWith("added"));
  });
}

test("describeResult: every refusal has a message", () => {
  for (const [, , code] of refused) assert.ok(describeResult(code)?.message);
});

test("describeResult: ignores anything unknown", () => {
  for (const code of [null, "", "nope", "toString", "__proto__", "<b>hi</b>"]) {
    assert.equal(describeResult(code), null, String(code));
  }
});
