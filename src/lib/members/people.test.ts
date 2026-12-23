import test from "node:test";
import assert from "node:assert/strict";
import {
  addMember,
  findMember,
  listMembers,
  removeMember,
  setAdmin,
  type Db,
} from "./people.ts";
import { createTestDb } from "./test-db.ts";

const sam = { email: "sam@example.com", name: "Sam" };
const alex = { email: "alex@example.com", name: "Alex" };

async function dbWithAdmins(...people: (typeof sam)[]): Promise<Db> {
  const db = createTestDb();
  for (const person of people) {
    await addMember(db, person);
    await setAdmin(db, person.email, true);
  }
  return db;
}

async function adminCount(db: Db): Promise<number> {
  const members = await listMembers(db);
  return members.filter((member) => member.isAdmin).length;
}

test("stores a tidied email and finds it whatever the capitals", async () => {
  const db = createTestDb();
  assert.equal(
    await addMember(db, { email: " Sam@Example.COM ", name: " Sam " }),
    "added",
  );
  assert.deepEqual(await findMember(db, "SAM@example.com"), {
    ...sam,
    isAdmin: false,
  });
});

test("finds nobody who has not been added", async () => {
  assert.equal(await findMember(createTestDb(), sam.email), null);
});

test("does not add the same email twice", async () => {
  const db = createTestDb();
  await addMember(db, sam);
  assert.equal(
    await addMember(db, { email: "SAM@Example.com", name: "Other" }),
    "exists",
  );
  assert.equal((await findMember(db, sam.email))?.name, "Sam");
});

test("rejects a bad email or a blank name", async () => {
  const db = createTestDb();
  const bad = [
    "nope",
    "",
    "a b@example.com",
    "sam@",
    "sam@example.com,",
    "sam@example.com;",
    "Sam<sam@example.com>",
  ];
  for (const email of bad) {
    assert.equal(await addMember(db, { email, name: "Sam" }), "invalid", email);
  }
  assert.equal(await addMember(db, { ...sam, name: "  " }), "invalid");
  assert.deepEqual(await listMembers(db), []);
});

test("lists members by name, ignoring capitals", async () => {
  const db = createTestDb();
  await addMember(db, sam);
  await addMember(db, { email: "bo@example.com", name: "bo" });
  await addMember(db, alex);
  const names = (await listMembers(db)).map((member) => member.name);
  assert.deepEqual(names, ["Alex", "bo", "Sam"]);
});

test("makes someone an admin and takes it away again", async () => {
  const db = await dbWithAdmins(alex);
  await addMember(db, sam);
  assert.equal(await setAdmin(db, " SAM@example.com", true), "done");
  assert.equal((await findMember(db, sam.email))?.isAdmin, true);
  assert.equal(await setAdmin(db, "Sam@Example.com", false), "done");
  assert.equal((await findMember(db, sam.email))?.isAdmin, false);
});

test("keeps the only admin", async () => {
  const db = await dbWithAdmins(sam);
  assert.equal(await removeMember(db, sam.email), "last-admin");
  assert.equal(await setAdmin(db, sam.email, false), "last-admin");
  assert.equal((await findMember(db, sam.email))?.isAdmin, true);
});

test("accepts changes that leave the only admin in place", async () => {
  const db = await dbWithAdmins(sam);
  await addMember(db, alex);
  assert.equal(await setAdmin(db, sam.email, true), "done");
  assert.equal(await setAdmin(db, alex.email, false), "done");
  assert.equal(await removeMember(db, alex.email), "done");
});

test("demoting both admins at once leaves one", async () => {
  const db = await dbWithAdmins(sam, alex);
  const results = await Promise.all([
    setAdmin(db, sam.email, false),
    setAdmin(db, alex.email, false),
  ]);
  assert.deepEqual(results.sort(), ["done", "last-admin"]);
  assert.equal(await adminCount(db), 1);
});

test("removing both admins at once leaves one", async () => {
  const db = await dbWithAdmins(sam, alex);
  const results = await Promise.all([
    removeMember(db, sam.email),
    removeMember(db, alex.email),
  ]);
  assert.deepEqual(results.sort(), ["done", "last-admin"]);
  assert.equal(await adminCount(db), 1);
});

test("removes a member whatever the capitals", async () => {
  const db = createTestDb();
  await addMember(db, sam);
  assert.equal(await removeMember(db, " SAM@Example.com "), "done");
  assert.equal(await findMember(db, sam.email), null);
});

test("reports someone who is not a member", async () => {
  const db = await dbWithAdmins(alex);
  assert.equal(await removeMember(db, sam.email), "not-found");
  assert.equal(await setAdmin(db, sam.email, true), "not-found");
  assert.equal(await setAdmin(db, sam.email, false), "not-found");
});
