import { test } from "node:test";
import assert from "node:assert/strict";
import {
  describeFile,
  describeFileInGroup,
  formatRehearsal,
  getFile,
  getSong,
  groupFiles,
  listFiles,
  listSongs,
  matchesSearch,
  type LibraryFile,
} from "./library.ts";
import { createTestDb } from "./test-db.ts";

const db = createTestDb();
const run = (sql: string, ...values: unknown[]) =>
  db
    .prepare(sql)
    .bind(...values)
    .run();

async function addSong(id: string, title: string, isCurrent = 1) {
  await run(
    "INSERT INTO songs (id, title, is_current) VALUES (?, ?, ?)",
    id,
    title,
    isCurrent,
  );
}

async function addFile(
  id: string,
  kind: LibraryFile["kind"],
  more: {
    song?: string;
    position?: number;
    group?: string;
    created?: string;
  } = {},
) {
  await run(
    `INSERT INTO files (id, song_id, kind, position, group_name, r2_key, file_name, content_type, size_bytes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'audio/mpeg', 10, ?)`,
    id,
    more.song ?? null,
    kind,
    more.position ?? 0,
    more.group ?? null,
    `key-${id}`,
    `${id}.mp3`,
    more.created ?? "2026-01-01 12:00:00",
  );
}

const ids = (items: { id: string }[]) => items.map(({ id }) => id);

test("songs: current ones first, then by title ignoring case", async () => {
  await addSong("old-a", "Almond tree", 0);
  await addSong("b", "banjo tune");
  await addSong("c", "Cabbage waltz");
  await addSong("a", "Apple round");
  await addSong("old-b", "aardvark blues", 0);
  const songs = await listSongs(db);
  assert.deepEqual(ids(songs), ["a", "b", "c", "old-b", "old-a"]);
  assert.deepEqual(songs[0], {
    id: "a",
    title: "Apple round",
    credit: null,
    notes: null,
    isCurrent: true,
  });
  assert.equal(songs[4].isCurrent, false);
});

test("getSong: the song and only its files, by position", async () => {
  await addFile("second", "track", { song: "a", position: 2 });
  await addFile("first", "score", { song: "a", position: 1 });
  await addFile("same-position", "track", { song: "a", position: 2 });
  await addFile("elsewhere", "track", { song: "b" });
  const found = await getSong(db, "a");
  assert.equal(found?.song.title, "Apple round");
  assert.deepEqual(ids(found!.files), ["first", "second", "same-position"]);
  assert.deepEqual((await getSong(db, "c"))?.files, []);
  assert.equal(await getSong(db, "nope"), null);
});

test("listFiles: recordings by rehearsal, newest first", async () => {
  await addFile("april", "recording", {
    group: "2026-04-28",
    // uploaded last, but not the newest rehearsal
    created: "2026-06-01 12:00:00",
  });
  await addFile("undated", "recording", { created: "2026-07-01 12:00:00" });
  await addFile("may-2", "recording", { group: "2026-05-12", position: 2 });
  await addFile("may-1", "recording", { group: "2026-05-12", position: 1 });
  await addFile("words", "recording", { group: "Spring workshop" });
  await addFile("no-such-day", "recording", { group: "2026-06-31" });
  assert.deepEqual(ids(await listFiles(db, "recording")), [
    "may-1",
    "may-2",
    "april",
    // not dates, so after everything dated
    "words",
    "no-such-day",
    "undated",
  ]);
});

test("listFiles: documents, newest first, whatever their position", async () => {
  await addFile("older", "document", { position: 1 });
  await addFile("newer", "document", {
    position: 2,
    created: "2026-02-01 12:00:00",
  });
  // added in the same second as "older", but after it
  await addFile("older-next", "document", { position: 0 });
  assert.deepEqual(ids(await listFiles(db, "document")), [
    "newer",
    "older-next",
    "older",
  ]);
});

test("getFile: one file by its id, not its storage key", async () => {
  assert.deepEqual(await getFile(db, "may-1"), {
    id: "may-1",
    songId: null,
    kind: "recording",
    part: null,
    label: null,
    groupName: "2026-05-12",
    position: 1,
    r2Key: "key-may-1",
    fileName: "may-1.mp3",
    contentType: "audio/mpeg",
    sizeBytes: 10,
  });
  assert.equal(await getFile(db, "key-may-1"), null);
});

const file = (more: Partial<LibraryFile>): LibraryFile => ({
  id: "1",
  songId: "a",
  kind: "track",
  part: null,
  label: null,
  groupName: null,
  position: 0,
  r2Key: "key",
  fileName: "Track 1.mp3",
  contentType: "audio/mpeg",
  sizeBytes: 10,
  ...more,
});

test("groupFiles: named and unnamed groups, as they first appear", () => {
  const files = [
    file({ id: "1", groupName: "B major" }),
    file({ id: "2" }),
    file({ id: "3", groupName: "A major" }),
    file({ id: "4", groupName: "B major" }),
    file({ id: "5" }),
  ];
  assert.deepEqual(
    groupFiles(files).map((group) => [group.name, ids(group.files)]),
    [
      ["B major", ["1", "4"]],
      [null, ["2", "5"]],
      ["A major", ["3"]],
    ],
  );
  assert.deepEqual(groupFiles([]), []);
});

test("describeFile: the part and label, or the file's name", () => {
  assert.equal(
    describeFile(file({ part: "Lead", label: "predominant" })),
    "Lead, predominant",
  );
  assert.equal(describeFile(file({ part: "Lead" })), "Lead");
  assert.equal(describeFile(file({ label: "Full score" })), "Full score");
  assert.equal(describeFile(file({})), "Track 1.mp3");
});

test("describeFileInGroup: adds the group, so two full mixes differ", () => {
  const mix = { part: "Full mix" };
  assert.equal(
    describeFileInGroup(file({ ...mix, groupName: "A major" })),
    "Full mix, A major",
  );
  assert.equal(
    describeFileInGroup(file({ ...mix, groupName: "2026-04-28" })),
    "Full mix, 28 April 2026",
  );
  assert.equal(describeFileInGroup(file(mix)), "Full mix");
});

test("formatRehearsal: a date in words, or anything else as it is", () => {
  assert.equal(formatRehearsal("2026-04-28"), "28 April 2026");
  assert.equal(formatRehearsal("2026-01-01"), "1 January 2026");
  for (const text of [
    "2026-13-45",
    "2026-02-30",
    "2026-04",
    "2026",
    " 2026-04-28",
    "Spring workshop",
    "",
  ]) {
    assert.equal(formatRehearsal(text), text);
  }
});

test("matchesSearch: ignores case, accents, apostrophes and punctuation", () => {
  const matches = (title: string, query: string) =>
    matchesSearch({ title, credit: null }, query);
  assert.ok(matches("Can't Buy Me Love", "cant buy"));
  assert.ok(matches("Can’t Buy Me Love", "CAN'T"));
  assert.ok(matches("Cant Buy Me Love", "can’t"));
  assert.ok(matches("Noël Nouvelet", "noel"));
  assert.ok(matches("Noel", "noe\u0308l"));
  assert.ok(matches("Doo-wop medley", "doo wop"));
  assert.ok(matches("Doo-wop medley", "  medley   doo "));
  assert.ok(!matches("Can't Buy Me Love", "cant sell"));
});

test("matchesSearch: searches the credit too, and an empty search finds all", () => {
  const song = { title: "Harbour lights", credit: "arr. Zoë O'Example" };
  assert.ok(matchesSearch(song, "zoe oexample"));
  assert.ok(matchesSearch(song, "harbour zoe"));
  assert.ok(matchesSearch(song, ""));
  assert.ok(matchesSearch(song, "  "));
  assert.ok(!matchesSearch({ ...song, credit: null }, "zoe"));
  assert.ok(!matchesSearch({ ...song, credit: null }, "null"));
});
