import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "./people.ts";
import { getFile, getSong, listFiles } from "./library.ts";
import { createTestDb } from "./test-db.ts";
import {
  deleteFile,
  deleteSong,
  saveUpload,
  type UploadBucket,
  type UploadInput,
} from "./uploads.ts";

interface Stored {
  bytes: number;
  contentType: string;
}

/** Storage that can be told to fail, and notes the order things happen in. */
function createTestBucket() {
  const objects = new Map<string, Stored>();
  const log: string[] = [];
  const bucket: UploadBucket = {
    async put(key, body, { httpMetadata }) {
      log.push("put");
      const bytes = (await new Response(body).arrayBuffer()).byteLength;
      objects.set(key, { bytes, contentType: httpMetadata.contentType });
      return { size: bytes };
    },
    async delete(keys) {
      log.push("delete");
      assert.ok([keys].flat().length <= 1000);
      for (const key of [keys].flat()) objects.delete(key);
    },
  };
  return { bucket, objects, log };
}

let db: Db;
let storage: ReturnType<typeof createTestBucket>;
let logged: string;

beforeEach(async (context) => {
  db = createTestDb();
  storage = createTestBucket();
  await db
    .prepare("INSERT INTO songs (id, title) VALUES ('a', 'A'), ('b', 'B')")
    .run();
  logged = "";
  // @ts-expect-error: the hook is given the test's own context
  context.mock.method(console, "error", (...parts: unknown[]) => {
    logged += `${parts.join(" ")}\n`;
  });
});

const input = (more: Partial<UploadInput> = {}): UploadInput => ({
  fileName: "Secret song - lead.mp3",
  sizeBytes: 5,
  kind: "track",
  songId: "a",
  part: "Lead",
  label: "",
  groupName: "",
  body: new Blob(["hello"]).stream(),
  ...more,
});
const save = (more: Partial<UploadInput> = {}, database = db) =>
  saveUpload(database, storage.bucket, input(more));
const saved = async (more: Partial<UploadInput> = {}) => {
  const result = await save(more);
  assert.ok(result.ok, JSON.stringify(result));
  return result.id;
};
const countRows = async () =>
  (await db.prepare("SELECT count(*) AS n FROM files").first<{ n: number }>())!
    .n;

/** The same database, except that statements like this one fail. */
const failing = (pattern: RegExp, afterwards = false): Db => ({
  ...db,
  prepare(sql) {
    const statement = db.prepare(sql);
    if (!pattern.test(sql)) return statement;
    const fail = async () => {
      throw new Error("Lost: Secret song");
    };
    return {
      ...statement,
      bind: (...values) => ({
        ...statement,
        first: fail,
        all: fail,
        async run() {
          if (afterwards) await statement.bind(...values).run();
          return fail();
        },
      }),
    };
  },
});

test("saveUpload: stores the file under a random key, with its type", async () => {
  const id = await saved({
    part: "  Lead ",
    label: " predominant",
    groupName: "A  major\n",
  });
  const file = (await getFile(db, id))!;
  assert.deepEqual(file, {
    id,
    songId: "a",
    kind: "track",
    part: "Lead",
    label: "predominant",
    groupName: "A major",
    position: 1,
    r2Key: file.r2Key,
    fileName: "Secret song - lead.mp3",
    contentType: "audio/mpeg",
    sizeBytes: 5,
  });
  assert.match(file.r2Key, /^[0-9a-f-]{36}$/);
  assert.deepEqual(
    [...storage.objects],
    [[file.r2Key, { bytes: 5, contentType: "audio/mpeg" }]],
  );
});

test("saveUpload: the same file twice is two files", async () => {
  await saved();
  await saved();
  assert.equal(storage.objects.size, 2);
  assert.equal(await countRows(), 2);
});

test("saveUpload: refuses what it can't take without touching storage", async () => {
  const refusals: [Partial<UploadInput>, string][] = [
    [{ fileName: "page.html" }, "type"],
    [{ fileName: "picture.svg" }, "type"],
    [{ fileName: "no extension" }, "type"],
    [{ sizeBytes: 95_000_001 }, "size"],
    [{ sizeBytes: 0 }, "empty"],
    [{ sizeBytes: NaN }, "details"],
    [{ sizeBytes: 1.5 }, "details"],
    [{ songId: "nope" }, "song"],
    [{ songId: null }, "song"],
    [{ kind: "document" }, "song"],
    [{ kind: "video" }, "details"],
    [{ kind: "" }, "details"],
    [{ part: "x".repeat(101) }, "details"],
    [{ label: "x".repeat(101) }, "details"],
    [{ groupName: "x".repeat(101) }, "details"],
    [{ fileName: `${"x".repeat(252)}.mp3` }, "details"],
    [{ kind: "recording", songId: null, groupName: "" }, "details"],
    [{ kind: "recording", songId: null, groupName: "2026-02-30" }, "details"],
  ];
  for (const [more, reason] of refusals) {
    assert.deepEqual(await save(more), { ok: false, reason });
  }
  assert.deepEqual(storage.log, []);
  assert.equal(await countRows(), 0);
});

test("saveUpload: takes a file of exactly 95 MB", async () => {
  storage.bucket.put = async () => ({ size: 95_000_000 });
  const id = await saved({ sizeBytes: 95_000_000 });
  assert.equal((await getFile(db, id))?.sizeBytes, 95_000_000);
});

test("saveUpload: recordings need a date, and neither they nor documents a song", async () => {
  const recording = await saved({
    kind: "recording",
    songId: null,
    groupName: "2026-04-28",
  });
  const document = await saved({
    kind: "document",
    songId: null,
    fileName: "Checklist.docx",
    part: "",
    label: "Checklist",
  });
  assert.equal((await getFile(db, recording))?.groupName, "2026-04-28");
  const file = await getFile(db, document);
  assert.equal(file?.part, null);
  assert.equal(file?.groupName, null);
});

test("saveUpload: no row if storing the file fails", async () => {
  storage.bucket.put = async () => {
    throw new Error("Lost: Secret song");
  };
  assert.deepEqual(await save(), { ok: false, reason: "failed" });
  assert.equal(await countRows(), 0);
  assert.doesNotMatch(logged, /Secret/);
});

test("saveUpload: a file that arrives short is not kept", async () => {
  assert.deepEqual(await save({ sizeBytes: 6 }), {
    ok: false,
    reason: "failed",
  });
  assert.equal(await countRows(), 0);
  assert.equal(storage.objects.size, 0);
});

test("saveUpload: removes the file if its row can't be added", async () => {
  assert.deepEqual(await save({}, failing(/^INSERT/)), {
    ok: false,
    reason: "failed",
  });
  assert.deepEqual(storage.log, ["put", "delete"]);
  assert.equal(storage.objects.size, 0);
  assert.match(logged, /Error/);
  assert.doesNotMatch(logged, /Secret/);
});

test("saveUpload: no broken entry if the row was added but the answer lost", async () => {
  assert.equal((await save({}, failing(/^INSERT/, true))).ok, false);
  assert.equal(await countRows(), 0);
  assert.equal(storage.objects.size, 0);
});

test("saveUpload: still answers if clearing up fails too", async () => {
  storage.bucket.delete = async () => {
    throw new Error("Lost: Secret song");
  };
  assert.deepEqual(await save({}, failing(/^(INSERT|DELETE)/)), {
    ok: false,
    reason: "failed",
  });
  assert.doesNotMatch(logged, /Secret/);
});

test("saveUpload: a song deleted during the upload leaves nothing behind", async () => {
  const put = storage.bucket.put;
  storage.bucket.put = async (...values) => {
    const object = await put(...values);
    assert.ok(await deleteSong(db, storage.bucket, "a"));
    return object;
  };
  assert.deepEqual(await save(), { ok: false, reason: "failed" });
  assert.equal(storage.objects.size, 0);
  assert.equal(await countRows(), 0);
});

test("saveUpload: new files go last, even when added at the same time", async () => {
  await db.prepare("UPDATE songs SET title = 'A'").run();
  await Promise.all([1, 2, 3, 4].map(() => saved({ groupName: "A major" })));
  const last = await saved({ kind: "score" });
  const { files } = (await getSong(db, "a"))!;
  assert.deepEqual(
    files.map(({ position }) => position),
    [1, 2, 3, 4, 5],
  );
  assert.equal(files.at(-1)?.id, last);
  // each song, and each other kind, has its own order
  await saved({ songId: "b" });
  await saved({ kind: "document", songId: null });
  await saved({ kind: "recording", songId: null, groupName: "2026-04-28" });
  assert.equal((await getSong(db, "b"))?.files[0].position, 1);
  assert.equal((await listFiles(db, "document"))[0].position, 1);
  assert.equal((await listFiles(db, "recording"))[0].position, 1);
});

test("deleteFile: removes one file, and its row before the file itself", async () => {
  const id = await saved();
  const other = await saved();
  storage.log.length = 0;
  const remove = storage.bucket.delete;
  storage.bucket.delete = async (keys) => {
    assert.equal(await getFile(db, id), null);
    return remove(keys);
  };
  assert.equal(await deleteFile(db, storage.bucket, id), true);
  assert.deepEqual(storage.log, ["delete"]);
  assert.deepEqual(
    [...storage.objects.keys()],
    [(await getFile(db, other))!.r2Key],
  );
  assert.equal(await deleteFile(db, storage.bucket, id), false);
  assert.deepEqual(storage.log, ["delete"]);
});

test("deleteFile: keeps the file if its row can't be removed", async () => {
  const id = await saved();
  await assert.rejects(deleteFile(failing(/^DELETE/), storage.bucket, id));
  assert.equal(storage.objects.size, 1);
  assert.ok(await getFile(db, id));
});

test("deleteFile: deleted even if the file itself can't be removed", async () => {
  const id = await saved();
  storage.bucket.delete = async () => {
    throw new Error("Lost: Secret song");
  };
  assert.equal(await deleteFile(db, storage.bucket, id), true);
  assert.equal(await getFile(db, id), null);
  assert.match(logged, /Error/);
  assert.doesNotMatch(logged, /Secret/);
});

test("deleteSong: removes the song, its files, and no others", async () => {
  await saved();
  await saved({ kind: "score", fileName: "Score.pdf" });
  const other = await saved({ songId: "b" });
  const document = await saved({ kind: "document", songId: null });
  assert.equal(await deleteSong(db, storage.bucket, "a"), true);
  assert.equal(await getSong(db, "a"), null);
  const kept = await Promise.all(
    [other, document].map((id) => getFile(db, id)),
  );
  assert.deepEqual(
    [...storage.objects.keys()].sort(),
    kept.map((file) => file!.r2Key).sort(),
  );
  assert.equal(await countRows(), 2);
  assert.equal(await deleteSong(db, storage.bucket, "a"), false);
});

test("deleteSong: a song without files", async () => {
  assert.equal(await deleteSong(db, storage.bucket, "b"), true);
  assert.deepEqual(storage.log, []);
  assert.equal(await getSong(db, "b"), null);
});

test("deleteSong: keeps everything if the song can't be removed", async () => {
  await saved();
  // stops the second of the two deletions
  await db
    .prepare(
      `CREATE TRIGGER keep BEFORE DELETE ON songs
       BEGIN SELECT RAISE(ABORT, 'no'); END`,
    )
    .run();
  await assert.rejects(deleteSong(db, storage.bucket, "a"));
  assert.equal((await getSong(db, "a"))?.files.length, 1);
  assert.equal(storage.objects.size, 1);
});

test("deleteSong: more files than storage removes in one go", async () => {
  await db
    .prepare(
      `WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1001)
       INSERT INTO files (id, song_id, kind, r2_key, file_name, content_type, size_bytes)
       SELECT 'f' || i, 'a', 'track', 'k' || i, 'n', 't', 1 FROM n`,
    )
    .run();
  storage.objects.set("k1", { bytes: 1, contentType: "t" });
  storage.objects.set("k1001", { bytes: 1, contentType: "t" });
  assert.equal(await deleteSong(db, storage.bucket, "a"), true);
  assert.equal(storage.objects.size, 0);
  assert.deepEqual(storage.log, ["delete", "delete"]);
});
