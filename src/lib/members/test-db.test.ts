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
