import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSong,
  describeFile,
  describeFileInGroup,
  formatRehearsal,
  getFile,
  getSong,
  groupFiles,
  listFiles,
  listSongs,
  listSuggestions,
  matchesSearch,
  moveFile,
  moveGroup,
  songFileLists,
  updateFile,
  updateSong,
  type LibraryFile,
} from "./library.ts";
import { createTestDb } from "./test-db.ts";

let db = createTestDb();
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
    describeFileInGroup(
      file({ ...mix, kind: "recording", groupName: "2026-04-28" }),
    ),
    "Full mix, 28 April 2026",
  );
  assert.equal(describeFileInGroup(file(mix)), "Full mix");
  // only a recording's group is a date
  assert.equal(
    describeFileInGroup(file({ ...mix, groupName: "2026-04-28" })),
    "Full mix, 2026-04-28",
  );
});

test("formatRehearsal: a date in words, or anything else as it is", () => {
  assert.equal(formatRehearsal("2026-04-28"), "28 April 2026");
  assert.equal(formatRehearsal("2026-01-01"), "1 January 2026");
  for (const text of [
    "2026-13-45",
    "2026-02-30",
    "0026-04-28",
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

test("songFileLists: tracks then scores, by group, each with its own id", () => {
  const lists = songFileLists([
    file({ id: "1", kind: "score" }),
    file({ id: "2", groupName: "A major" }),
    file({ id: "3" }),
  ]);
  assert.deepEqual(
    lists.map(({ files, ...list }) => ({ ...list, files: ids(files) })),
    [
      {
        id: "track-0",
        heading: "Learning tracks: A major",
        kind: "track",
        groupName: "A major",
        canMoveUp: false,
        canMoveDown: true,
        files: ["2"],
      },
      {
        id: "track-1",
        heading: "Learning tracks",
        kind: "track",
        groupName: null,
        canMoveUp: true,
        canMoveDown: false,
        files: ["3"],
      },
      {
        id: "score-0",
        heading: "Scores",
        kind: "score",
        groupName: null,
        canMoveUp: false,
        canMoveDown: false,
        files: ["1"],
      },
    ],
  );
});

const songInput = { title: "New", credit: "", notes: "", isCurrent: true };

test("createSong: tidies what was typed, and needs a title", async () => {
  db = createTestDb();
  const id = await createSong(db, {
    title: "  Harbour\n lights ",
    credit: " ",
    notes: " One\r\nTwo \n",
    isCurrent: false,
  });
  assert.deepEqual((await getSong(db, id!))?.song, {
    id,
    title: "Harbour lights",
    credit: null,
    notes: "One\nTwo",
    isCurrent: false,
  });
  assert.equal(await createSong(db, { ...songInput, title: " \t " }), null);
  for (const more of [
    { title: "x".repeat(201) },
    { credit: "x".repeat(201) },
    { notes: "x".repeat(5001) },
  ]) {
    assert.equal(await createSong(db, { ...songInput, ...more }), null);
  }
  assert.equal((await listSongs(db)).length, 1);
});

test("updateSong: changes one song, or says why not", async () => {
  db = createTestDb();
  await addSong("a", "A");
  await addSong("b", "B");
  const more = {
    title: "Z",
    credit: "arr. Zed",
    notes: "Hum",
    isCurrent: false,
  };
  assert.equal(await updateSong(db, "a", more), "done");
  assert.deepEqual((await getSong(db, "a"))?.song, { id: "a", ...more });
  assert.equal((await getSong(db, "b"))?.song.title, "B");
  assert.equal(await updateSong(db, "a", { ...more, title: "" }), "invalid");
  assert.equal((await getSong(db, "a"))?.song.title, "Z");
  assert.equal(await updateSong(db, "nope", more), "not-found");
});

const details = { kind: "track", part: "", label: "", groupName: "" };

test("updateFile: changes a file's details, or says why not", async () => {
  db = createTestDb();
  await addSong("a", "A");
  await addFile("one", "track", { song: "a", position: 3, group: "Old" });
  await addFile("two", "track", { song: "a", position: 4, group: "Old" });
  const change = {
    ...details,
    kind: "score",
    part: " Bass ",
    groupName: "New",
  };
  assert.equal(await updateFile(db, "one", change), "done");
  const one = await getFile(db, "one");
  assert.deepEqual(
    [one?.kind, one?.part, one?.label, one?.groupName, one?.position],
    ["score", "Bass", null, "New", 3],
  );
  assert.equal((await getFile(db, "two"))?.groupName, "Old");
  const long = { ...details, part: "x".repeat(101) };
  assert.equal(await updateFile(db, "one", long), "invalid");
  assert.equal(await updateFile(db, "nope", details), "not-found");
});

test("updateFile: a new group doesn't change the order of the groups", async () => {
  db = createTestDb();
  await addSong("a", "A");
  await addSong("b", "B");
  for (const [index, id] of ["x1", "x2", "y1", "y2", "z1"].entries()) {
    const group = id[0].toUpperCase();
    await addFile(id, "track", { song: "a", group, position: index + 1 });
  }
  await addFile("score", "score", { song: "a", group: "Y", position: 20 });
  await addFile("elsewhere", "track", { song: "b", group: "Y", position: 30 });
  const order = async () =>
    songFileLists((await getSong(db, "a"))!.files)
      .filter(({ kind }) => kind === "track")
      .map((list) => `${list.groupName}: ${ids(list.files).join(" ")}`);
  const regroup = (id: string, groupName: string) =>
    updateFile(db, id, { ...details, kind: "track", groupName });

  assert.equal(await regroup("x1", "Y"), "done");
  assert.deepEqual(await order(), ["X: x2", "Y: y1 y2 x1", "Z: z1"]);
  // saved again without a new group, it stays where it is
  assert.equal(await regroup("y1", "Y"), "done");
  assert.deepEqual(await order(), ["X: x2", "Y: y1 y2 x1", "Z: z1"]);
  // renamed one file at a time, a group keeps its place and its order
  for (const id of ["y1", "y2", "x1"]) await regroup(id, "New");
  assert.deepEqual(await order(), ["X: x2", "New: y1 y2 x1", "Z: z1"]);
});

test("updateFile: a file stays with its song, or stays without one", async () => {
  db = createTestDb();
  await addSong("a", "A");
  await addFile("track", "track", { song: "a" });
  await addFile("recording", "recording", { group: "2026-04-28" });
  const dated = { ...details, kind: "recording", groupName: "2026-05-12" };
  assert.equal(await updateFile(db, "track", dated), "invalid");
  assert.equal(await updateFile(db, "recording", details), "invalid");
  const toDocument = { ...details, kind: "document" };
  assert.equal(await updateFile(db, "recording", toDocument), "invalid");
  assert.equal(await updateFile(db, "recording", dated), "done");
  assert.equal((await getFile(db, "recording"))?.groupName, "2026-05-12");
  const undated = { ...dated, groupName: "May" };
  assert.equal(await updateFile(db, "recording", undated), "invalid");
  const shortYear = { ...dated, groupName: "0026-05-12" };
  assert.equal(await updateFile(db, "recording", shortYear), "invalid");
});

test("moveFile: swaps with its neighbour in the same group", async () => {
  db = createTestDb();
  await addSong("a", "A");
  await addSong("b", "B");
  // two groups and a score, mixed together, with places shared and missing
  await addFile("x1", "track", { song: "a", group: "X" });
  await addFile("y1", "track", { song: "a", group: "Y" });
  await addFile("x2", "track", { song: "a", group: "X" });
  await addFile("s1", "score", { song: "a", group: "X" });
  await addFile("y2", "track", { song: "a", group: "Y", position: 7 });
  await addFile("x3", "track", { song: "a", group: "X", position: 7 });
  await addFile("n1", "track", { song: "a", position: 9 });
  await addFile("n2", "track", { song: "a", position: 9 });
  await addFile("elsewhere", "track", { song: "b", group: "X", position: 5 });
  const order = async () => ids((await getSong(db, "a"))!.files).join(" ");

  assert.equal(await moveFile(db, "x3", "up"), true);
  assert.equal(await order(), "x1 y1 x3 s1 y2 x2 n1 n2");
  assert.equal(await moveFile(db, "x3", "up"), true);
  assert.equal(await order(), "x3 y1 x1 s1 y2 x2 n1 n2");
  assert.equal(await moveFile(db, "y1", "down"), true);
  assert.equal(await order(), "x3 y2 x1 s1 y1 x2 n1 n2");
  assert.equal(await moveFile(db, "n1", "down"), true);
  assert.equal(await order(), "x3 y2 x1 s1 y1 x2 n2 n1");

  // the first and last of each group, and the only one of its kind
  for (const [id, direction] of [
    ["x3", "up"],
    ["x2", "down"],
    ["y2", "up"],
    ["y1", "down"],
    ["s1", "up"],
    ["s1", "down"],
    ["nope", "up"],
  ] as const) {
    assert.equal(await moveFile(db, id, direction), false, id + direction);
  }
  assert.equal(await order(), "x3 y2 x1 s1 y1 x2 n2 n1");
  assert.equal((await getFile(db, "elsewhere"))?.position, 5);
});

test("moveFile: recordings move within their rehearsal", async () => {
  db = createTestDb();
  await addFile("may-1", "recording", { group: "2026-05-12" });
  await addFile("april", "recording", { group: "2026-04-28" });
  await addFile("may-2", "recording", { group: "2026-05-12" });
  await addFile("document", "document", { position: 4 });
  assert.equal(await moveFile(db, "may-2", "up"), true);
  assert.equal(await moveFile(db, "april", "up"), false);
  assert.deepEqual(ids(await listFiles(db, "recording")), [
    "may-2",
    "may-1",
    "april",
  ]);
  assert.equal((await getFile(db, "document"))?.position, 4);
});

test("moveGroup: swaps with the next group of its song and kind", async () => {
  db = createTestDb();
  await addSong("a", "A");
  await addSong("b", "B");
  // mixed together, with places shared and missing
  await addFile("x1", "track", { song: "a", group: "X" });
  await addFile("s1", "score", { song: "a", group: "Y" });
  await addFile("n1", "track", { song: "a" });
  await addFile("y1", "track", { song: "a", group: "Y", position: 5 });
  await addFile("x2", "track", { song: "a", group: "X", position: 5 });
  await addFile("n2", "track", { song: "a", position: 6 });
  await addFile("s2", "score", { song: "a", group: "X", position: 9 });
  await addFile("elsewhere", "track", { song: "b", group: "X", position: 5 });
  const order = async (kind = "track") => {
    const { files } = (await getSong(db, "a"))!;
    return groupFiles(files.filter((file) => file.kind === kind))
      .map((group) => ids(group.files).join(" "))
      .join(" | ");
  };
  assert.equal(await order(), "x1 x2 | n1 n2 | y1");

  assert.equal(await moveGroup(db, "a", "track", "Y", "up"), true);
  assert.equal(await order(), "x1 x2 | y1 | n1 n2");
  assert.equal(await moveGroup(db, "a", "track", null, "up"), true);
  assert.equal(await order(), "x1 x2 | n1 n2 | y1");
  assert.equal(await moveGroup(db, "a", "track", "X", "down"), true);
  assert.equal(await order(), "n1 n2 | x1 x2 | y1");
  assert.equal(await moveGroup(db, "a", "score", "X", "up"), true);
  assert.equal(await order("score"), "s2 | s1");

  for (const [kind, group, direction] of [
    ["track", null, "up"],
    ["track", "Y", "down"],
    ["score", "X", "up"],
    ["track", "nope", "up"],
    ["recording", null, "up"],
  ] as const) {
    assert.equal(await moveGroup(db, "a", kind, group, direction), false);
  }
  assert.equal(await moveGroup(db, "nope", "track", "X", "down"), false);
  assert.equal(await order(), "n1 n2 | x1 x2 | y1");
  assert.equal(await order("score"), "s2 | s1");
  assert.equal((await getFile(db, "elsewhere"))?.position, 5);
  // and the files can still be moved one by one
  assert.equal(await moveFile(db, "x2", "up"), true);
  assert.equal(await order(), "n1 n2 | x2 x1 | y1");
});

test("listSuggestions: what songs' files already use, once each", async () => {
  db = createTestDb();
  assert.deepEqual(await listSuggestions(db), {
    parts: [],
    labels: [],
    groups: [],
  });
  await addSong("a", "A");
  for (const [id, part, label, group] of [
    ["1", "Tenor", "missing", "B major"],
    ["2", "bass", "left", "A major"],
    ["3", "Tenor", null, null],
  ]) {
    await addFile(id!, "track", { song: "a", group: group ?? undefined });
    await run(
      "UPDATE files SET part = ?, label = ? WHERE id = ?",
      part,
      label,
      id,
    );
  }
  // a rehearsal's date and name are no use to a song
  await addFile("4", "recording", { group: "2026-04-28" });
  await run("UPDATE files SET label = 'Warm-up' WHERE id = '4'");
  assert.deepEqual(await listSuggestions(db), {
    parts: ["bass", "Tenor"],
    labels: ["left", "missing"],
    groups: ["A major", "B major"],
  });
});
