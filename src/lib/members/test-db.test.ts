import test from "node:test";
import assert from "node:assert/strict";
import { createTestDb } from "./test-db.ts";

test("refuses the wrong number of bound values, as D1 does", async () => {
  const statement = createTestDb().prepare(
    "SELECT * FROM members WHERE email = ? AND name = ?",
  );
  const wrong = /Wrong number of parameter bindings/;
  await assert.rejects(statement.first(), wrong);
  await assert.rejects(statement.bind("a").all(), wrong);
  await assert.rejects(statement.bind("a", "b", "c").run(), wrong);
});

test("the database refuses a missing primary key", async () => {
  const db = createTestDb();
  const inserts = {
    "members.email": "INSERT INTO members (email, name) VALUES (?, 'Sam')",
    "songs.id": "INSERT INTO songs (id, title) VALUES (?, 'Song')",
    "files.id":
      "INSERT INTO files (id, kind, r2_key, file_name, content_type, size_bytes) VALUES (?, 'document', 'k', 'n', 't', 1)",
  };
  for (const [column, sql] of Object.entries(inserts)) {
    await assert.rejects(
      db.prepare(sql).bind(null).run(),
      { message: `NOT NULL constraint failed: ${column}` },
      column,
    );
  }
});

test("a batch happens in full or not at all, as in D1", async () => {
  const db = createTestDb();
  const add = (email: string) =>
    db
      .prepare(
        "INSERT INTO members (email, name) VALUES (?, 'Sam') RETURNING email",
      )
      .bind(email);
  const count = async () =>
    (await db.prepare("SELECT * FROM members").all()).results.length;
  assert.deepEqual(
    await db.batch([add("a@example.com"), add("b@example.com")]),
    [
      { results: [{ email: "a@example.com" }] },
      { results: [{ email: "b@example.com" }] },
    ],
  );
  await assert.rejects(db.batch([add("c@example.com"), add("a@example.com")]));
  assert.equal(await count(), 2);
});
