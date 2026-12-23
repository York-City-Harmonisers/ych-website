import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildImportList,
  describeDriveFile,
  formatImportList,
  importSql,
  readImportList,
  type ImportRow,
} from "./drive-import.ts";
import { servedType } from "./files.ts";
import { getSong, listFiles, listSongs } from "./library.ts";
import { createTestDb } from "./test-db.ts";

const track = {
  kind: "track",
  isCurrent: true,
  part: null,
  label: null,
  group: null,
};

test("describeDriveFile: tracks", () => {
  const cases: [string, object][] = [
    [
      "New York, New York/New York, New York - Lead Predominant.mp3",
      { song: "New York, New York", part: "Lead", label: "predominant" },
    ],
    [
      "New York, New York/New York, New York.mp3",
      { song: "New York, New York", part: "Full mix" },
    ],
    [
      "God Only Knows/GOK - Bb Major (Chorus key)/GOK - Baritone Left (Bb).mp3",
      {
        song: "God Only Knows",
        part: "Baritone",
        label: "left",
        group: "GOK - Bb Major (Chorus key)",
      },
    ],
    [
      "God Only Knows/GOK - A Major/God Only Knows - No Tenor.mp3",
      {
        song: "God Only Knows",
        part: "Tenor",
        label: "missing",
        group: "GOK - A Major",
      },
    ],
    [
      "Songbird/Metronome Teach Tracks/Bass Missing Metro.mp3",
      {
        song: "Songbird",
        part: "Bass",
        label: "missing",
        group: "Metronome Teach Tracks",
      },
    ],
    [
      "Can't Buy Me Love/CBML Left Predominant/Bari.mp3",
      {
        song: "Can't Buy Me Love",
        part: "Baritone",
        group: "CBML Left Predominant",
      },
    ],
    [
      "Christmas Repertoire/We Wish You a Merry Christmas/WWYAMC BARI.mp3",
      { song: "We Wish You a Merry Christmas", part: "Baritone" },
    ],
    [
      "The Parting Glass/THE-PARTING-GLASS-SOP.mp3",
      { song: "The Parting Glass", part: "Soprano" },
    ],
    [
      "ARCHIVED/Music of the Night/Audition Section/BaritonePredom(cut).mp3",
      {
        song: "Music of the Night",
        isCurrent: false,
        part: "Baritone",
        label: "predominant",
        group: "Audition Section",
      },
    ],
  ];
  for (const [path, expected] of cases) {
    assert.deepEqual(
      describeDriveFile(`Repertoire/${path}`),
      { ...track, ...expected },
      path,
    );
  }
});

test("describeDriveFile: titles aren't mistaken for parts", () => {
  const of = (path: string) => describeDriveFile(`Repertoire/${path}`);
  assert.equal(
    of("All About That Bass/All About That Bass - Lead.mp3")?.part,
    "Lead",
  );
  assert.equal(
    of("All About That Bass/All_About_That_Bass.mp3")?.part,
    "Full mix",
  );
  assert.equal(of("Songbird/FullMix(chorus).mp3")?.part, "Full mix");
  assert.equal(of("Songbird/Songbird - Tenor 2.mp3")?.part, "Tenor 2");
});

test("describeDriveFile: a track it can't work out keeps its own words", () => {
  const of = (name: string) => describeDriveFile(`Repertoire/Songbird/${name}`);
  assert.deepEqual(of("Songbird - Choreography.mp3"), {
    ...track,
    song: "Songbird",
    label: "Choreography",
  });
  assert.equal(of("Lead and Tenor.mp3")?.part, null);
  assert.equal(of("Lead and Tenor.mp3")?.label, "Lead and Tenor");
});

test("describeDriveFile: names changed by downloading them", () => {
  // Drive swaps apostrophes, and macOS writes accents as separate characters.
  const love = "Repertoire/Can_t Buy Me Love/Can_t Buy Me Love - Bari.mp3";
  assert.equal(describeDriveFile(love)?.song, "Can't Buy Me Love");
  assert.equal(describeDriveFile(love)?.part, "Baritone");
  const noel = "Repertoire/Noe\u0308l/Noe\u0308l - Lead.mp3";
  assert.equal(describeDriveFile(noel)?.song, "No\u00ebl");
});

test("describeDriveFile: scores, recordings and documents", () => {
  assert.deepEqual(describeDriveFile("Repertoire/Songbird/SONGBIRD.pdf"), {
    ...track,
    kind: "score",
    song: "Songbird",
  });
  assert.deepEqual(
    describeDriveFile("Recordings/2 Rehearsal 28-04-26/4 Parting Glass.mp3"),
    {
      ...track,
      kind: "recording",
      song: null,
      label: "Parting Glass",
      group: "2026-04-28",
    },
  );
  assert.equal(
    describeDriveFile("Recordings/Spring workshop/1 Warm up.mp3")?.group,
    null,
  );
  assert.deepEqual(describeDriveFile("Resources/Guidance/Warming up.pdf"), {
    ...track,
    kind: "document",
    song: null,
    label: "Warming up",
  });
});

test("describeDriveFile: skips everything else", () => {
  for (const path of [
    "Meeting Minutes/Music Team/Minutes.pdf",
    "Google Forms/Survey.pdf",
    "Repertoire/Songbird/page.html",
    "Repertoire/Songbird/Planning.xlsx",
    "Repertoire/Loose file.mp3",
    "Repertoire/ARCHIVED/Loose file.mp3",
    "Resources/Loose recording.mp3",
    "Recordings/Loose recording.mp3",
    "Loose file.pdf",
  ]) {
    assert.equal(describeDriveFile(path), null, path);
  }
});

const paths = [
  "Repertoire/Songbird/SONGBIRD.pdf",
  "Repertoire/Songbird/Slow/Bass Missing.mp3",
  "Repertoire/Songbird/Slow/Full Mix.mp3",
  "Repertoire/Songbird/Tenor.mp3",
  "Repertoire/Songbird/Bass Missing.mp3",
  "Repertoire/Songbird/Bass Predominant.mp3",
  "Repertoire/Songbird/Mix.mp3",
  'Repertoire/ARCHIVED/It\'s Over, "Now"/Lead.mp3',
  "Recordings/1 Rehearsal 28-04-26/10 Last.mp3",
  "Recordings/1 Rehearsal 28-04-26/2 Second.mp3",
  "Resources/Warming up.pdf",
  "Google Forms/Survey.pdf",
];

test("buildImportList: in the order to show, with what was skipped", () => {
  const { rows, skipped } = buildImportList(paths);
  assert.deepEqual(skipped, ["Google Forms/Survey.pdf"]);
  assert.deepEqual(
    rows.map(({ path }) => path),
    [
      'Repertoire/ARCHIVED/It\'s Over, "Now"/Lead.mp3',
      "Repertoire/Songbird/Mix.mp3",
      "Repertoire/Songbird/Tenor.mp3",
      "Repertoire/Songbird/Bass Predominant.mp3",
      "Repertoire/Songbird/Bass Missing.mp3",
      "Repertoire/Songbird/Slow/Full Mix.mp3",
      "Repertoire/Songbird/Slow/Bass Missing.mp3",
      "Repertoire/Songbird/SONGBIRD.pdf",
      "Recordings/1 Rehearsal 28-04-26/2 Second.mp3",
      "Recordings/1 Rehearsal 28-04-26/10 Last.mp3",
      "Resources/Warming up.pdf",
    ],
  );
  const again = buildImportList([...paths].reverse());
  assert.deepEqual(again.rows, rows);
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  assert.ok(rows.every(({ id }) => uuid.test(id)));
  assert.equal(new Set(rows.map(({ id }) => id)).size, rows.length);
});

test("readImportList: reads back what formatImportList writes", () => {
  const { rows } = buildImportList(paths);
  const { files, songs, problems } = readImportList(formatImportList(rows));
  assert.deepEqual(problems, []);
  assert.equal(files.length, 11);
  assert.deepEqual(
    songs.map(({ title, isCurrent }) => [title, isCurrent]),
    [
      ['It\'s Over, "Now"', false],
      ["Songbird", true],
    ],
  );
  assert.deepEqual(
    files
      .filter(({ kind }) => kind === "track" || kind === "score")
      .map((file) => file.position),
    [1, 1, 2, 3, 4, 5, 6, 7],
  );
  for (const { contentType } of files) {
    assert.equal(servedType(contentType).contentType, contentType);
  }
});

const row: ImportRow = {
  song: "Songbird",
  current: "yes",
  kind: "track",
  group: "",
  part: "Lead",
  label: "",
  path: "Repertoire/Songbird/Lead.mp3",
  id: "0f9ac1f4-5f5c-8f0e-9d3c-3f8a3c0b7a11",
};
const problemsWith = (...changes: Partial<ImportRow>[]) =>
  readImportList(
    formatImportList(changes.map((change) => ({ ...row, ...change }))),
  ).problems;

test("readImportList: takes what spreadsheets do to a file", () => {
  const text = formatImportList([row]).replaceAll("\n", "\r\n");
  const { files, problems } = readImportList(
    `\ufeff${text}\r\n\t\t\t\t\t\t\t\r\n`,
  );
  assert.deepEqual(problems, []);
  assert.equal(files.length, 1);
  assert.deepEqual(problemsWith({ current: "YES", kind: "Track" }), []);
});

test("readImportList: says what is wrong and where", () => {
  assert.deepEqual(problemsWith({}), []);
  const long = "x".repeat(101);
  const recording = { kind: "recording", song: "", part: "" };
  for (const change of [
    { song: "" },
    { song: "x".repeat(201) },
    { current: "perhaps" },
    { kind: "video" },
    { part: long },
    { label: long },
    { group: long },
    { path: "Repertoire/Songbird/Lead.html" },
    { path: "" },
    { path: "../Lead.mp3" },
    { id: "1" },
    { ...recording, group: "28/04/2026" },
    { ...recording, group: "" },
    { ...recording, group: "2026-04-28", song: "Songbird" },
  ]) {
    const problems = problemsWith(change);
    assert.equal(problems.length, 1, JSON.stringify(change));
    assert.match(problems[0], /^Line 2: /);
  }
  assert.match(problemsWith({}, {})[0], /^Line 3: /);
  const other = { id: row.id.replace("0f9", "1f9"), path: "b/Bass.mp3" };
  assert.match(problemsWith({}, { ...other, current: "no" })[0], /^Line 3: /);
  assert.equal(readImportList("nonsense").problems.length, 1);
});

test("importSql: adds everything once, however often it runs", async () => {
  const db = createTestDb();
  const list = readImportList(formatImportList(buildImportList(paths).rows));
  const sizes = new Map(list.files.map(({ id }, index) => [id, index + 1]));
  for (let run = 0; run < 2; run++) {
    for (const sql of importSql(list, sizes)) await db.prepare(sql).run();
  }
  const songs = await listSongs(db);
  assert.deepEqual(
    songs.map(({ title }) => title),
    ["Songbird", 'It\'s Over, "Now"'],
  );
  const found = await getSong(db, songs[0].id);
  assert.deepEqual(
    found?.files.map(({ fileName }) => fileName),
    [
      "Mix.mp3",
      "Tenor.mp3",
      "Bass Predominant.mp3",
      "Bass Missing.mp3",
      "Full Mix.mp3",
      "Bass Missing.mp3",
      "SONGBIRD.pdf",
    ],
  );
  const recordings = await listFiles(db, "recording");
  assert.deepEqual(
    recordings.map(({ label, groupName }) => [label, groupName]),
    [
      ["Second", "2026-04-28"],
      ["Last", "2026-04-28"],
    ],
  );
  assert.equal((await listFiles(db, "document")).length, 1);
});

test("importSql: a clash is an error, not a file left out", async () => {
  const db = createTestDb();
  const list = readImportList(formatImportList([row]));
  list.files[0].songId = "missing";
  const [, addFile] = importSql(list, new Map([[row.id, 1]]));
  await assert.rejects(async () => db.prepare(addFile).run());
});
