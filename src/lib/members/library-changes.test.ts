import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "./people.ts";
import {
  applyLibraryChange,
  deleteSongQuestion,
  findLibraryResult,
  resultAddress,
} from "./library-changes.ts";
import { getFile, getSong, listSongs } from "./library.ts";
import { createTestDb } from "./test-db.ts";

let db: Db;
let removed: string[];
const bucket = {
  put: async () => assert.fail("nothing is stored here"),
  delete: async (keys: string | string[]) =>
    void removed.push(...[keys].flat()),
};

beforeEach(async () => {
  db = createTestDb();
  removed = [];
  await db
    .prepare("INSERT INTO songs (id, title) VALUES ('a', 'A'), ('b', 'B')")
    .run();
  await db
    .prepare(
      `INSERT INTO files (id, song_id, kind, position, r2_key, file_name, content_type, size_bytes)
       VALUES ('1', 'a', 'track', 1, 'k1', '1.mp3', 'audio/mpeg', 1),
         ('2', 'a', 'track', 2, 'k2', '2.mp3', 'audio/mpeg', 1)`,
    )
    .run();
});

const send = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return applyLibraryChange(db, bucket, form);
};

test("adding a song goes to that song", async () => {
  const change = await send({
    action: "add-song",
    title: "Harbour lights",
    credit: "arr. Sam Sample",
    notes: "",
    current: "on",
  });
  assert.equal(change.code, "added");
  assert.deepEqual((await getSong(db, change.songId!))?.song, {
    id: change.songId,
    title: "Harbour lights",
    credit: "arr. Sam Sample",
    notes: null,
    isCurrent: true,
  });
  assert.deepEqual(await send({ action: "add-song", title: " " }), {
    code: "invalid-song",
  });
});

test("saving a song: an unticked box means not current", async () => {
  const save = { action: "save-song", song: "a", title: "Z" };
  assert.deepEqual(await send(save), { code: "saved" });
  const song = (await getSong(db, "a"))!.song;
  assert.equal(song.title, "Z");
  assert.equal(song.isCurrent, false);
  assert.equal((await send({ ...save, title: "" })).code, "invalid-song");
  assert.equal((await send({ ...save, song: "nope" })).code, "not-found");
});

test("saving a file and moving it lead back to that file", async () => {
  assert.deepEqual(
    await send({ action: "save-file", file: "1", kind: "track", part: "Lead" }),
    { code: "saved", fileId: "1" },
  );
  assert.equal((await getFile(db, "1"))?.part, "Lead");
  assert.deepEqual(await send({ action: "move-down", file: "1" }), {
    code: "moved",
    fileId: "1",
  });
  assert.deepEqual(await send({ action: "move-down", file: "1" }), {
    code: "not-moved",
  });
  assert.deepEqual(await send({ action: "move-up", file: "1" }), {
    code: "moved",
    fileId: "1",
  });
  // back at the top of the page, where the message is
  assert.deepEqual(
    await send({ action: "save-file", file: "1", kind: "document" }),
    { code: "invalid-file" },
  );
  assert.equal(
    (await send({ action: "save-file", file: "nope", kind: "track" })).code,
    "not-found",
  );
});

test("deleting a file", async () => {
  assert.deepEqual(await send({ action: "delete-file", file: "1" }), {
    code: "deleted",
  });
  assert.deepEqual(removed, ["k1"]);
  assert.equal(
    (await send({ action: "delete-file", file: "1" })).code,
    "not-found",
  );
});

test("deleting a song", async () => {
  assert.deepEqual(
    await send({ action: "delete-song", song: "a", files: "1,2" }),
    { code: "deleted", songDeleted: true },
  );
  assert.deepEqual(removed.sort(), ["k1", "k2"]);
  assert.equal((await listSongs(db)).length, 1);
  assert.equal(
    (await send({ action: "delete-song", song: "a", files: "" })).code,
    "not-found",
  );
});

test("a song isn't deleted if it has files that the question didn't count", async () => {
  for (const files of ["", "1", "1,3", "nope"]) {
    assert.deepEqual(await send({ action: "delete-song", song: "a", files }), {
      code: "files-changed",
    });
  }
  assert.equal((await getSong(db, "a"))?.files.length, 2);
  assert.deepEqual(removed, []);
});

test("anything else changes nothing", async () => {
  assert.deepEqual(await send({}), { code: "unknown-action" });
  assert.deepEqual(await send({ action: "delete" }), {
    code: "unknown-action",
  });
});

test("deleteSongQuestion: counts the files", () => {
  const ask = (count: number) => deleteSongQuestion("Songbird", count);
  assert.equal(ask(0), "Delete Songbird? This can't be undone.");
  assert.equal(ask(1), "Delete Songbird and its 1 file? This can't be undone.");
  assert.equal(
    ask(28),
    "Delete Songbird and its 28 files? This can't be undone.",
  );
});

test("moving a group leads back to its first file", async () => {
  await db.prepare("UPDATE files SET group_name = 'B' WHERE id = '2'").run();
  const move = { song: "a", kind: "track", file: "1", group: "" };
  assert.deepEqual(await send({ ...move, action: "move-group-down" }), {
    code: "group-moved",
    fileId: "1",
  });
  assert.equal((await getSong(db, "a"))?.files[0].id, "2");
  assert.deepEqual(await send({ ...move, action: "move-group-down" }), {
    code: "not-moved",
  });
  assert.equal(
    (await send({ ...move, action: "move-group-up" })).code,
    "group-moved",
  );
  assert.equal((await getSong(db, "a"))?.files[0].id, "1");
});

test("findLibraryResult: only our own codes, by a file that is on the page", () => {
  const find = (query: string) =>
    findLibraryResult(new URLSearchParams(query), [{ id: "1" }]);
  assert.deepEqual(find("result=moved&at=1"), {
    message: "Moved.",
    fileId: "1",
    isAboutGroup: false,
  });
  assert.deepEqual(find("result=group-moved&at=1"), {
    message: "Moved.",
    fileId: "1",
    isAboutGroup: true,
  });
  for (const query of ["result=saved", "result=saved&at=gone"]) {
    assert.deepEqual(find(query), {
      message: "Saved.",
      fileId: null,
      isAboutGroup: false,
    });
  }
  for (const query of ["", "at=1", "result=%3Cb%3E", "result=toString"]) {
    assert.equal(find(query), null);
  }
});

test("resultAddress: the code, and the file if there is one", () => {
  assert.equal(resultAddress("/p", { code: "saved" }), "/p?result=saved");
  assert.equal(
    resultAddress("/p", { code: "moved", fileId: "a&b" }),
    "/p?result=moved&at=a%26b",
  );
});
