import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "./people.ts";
import { getFile, getSong, listFiles, moveFile, moveGroup } from "./library.ts";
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
  batch: crypto.randomUUID(),
  order: 0,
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

/**
 * The same database, except that statements like this one fail, and that a
 * batch fails too: before it runs, or only once it has.
 */
const failing = (
  pattern: RegExp,
  batch: "works" | "fails" | "loses its answer" = "works",
): Db => ({
  ...db,
  async batch(statements) {
    if (batch === "fails") throw new Error("Lost: Secret song");
    const results = await db.batch<never>(statements);
    if (batch === "works") return results;
    throw new Error("Lost: Secret song");
  },
  prepare(sql) {
    const statement = db.prepare(sql);
    if (!pattern.test(sql)) return statement;
    const fail = async () => {
      throw new Error("Lost: Secret song");
    };
    return {
      ...statement,
      bind: () => ({
        ...statement,
        first: fail,
        all: fail,
        run: fail,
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
  // random, apart from its place in its batch
  assert.match(file.r2Key, /^[0-9a-f-]{36}\/0000\/[0-9a-f-]{36}$/);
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
    [{ batch: "" }, "details"],
    [{ batch: "%" }, "details"],
    [{ order: -1 }, "details"],
    [{ order: 1.5 }, "details"],
    [{ order: NaN }, "details"],
    [{ order: 10_000 }, "details"],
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
  assert.deepEqual(await save({}, failing(/^$/, "fails")), {
    ok: false,
    reason: "failed",
  });
  assert.deepEqual(storage.log, ["put", "delete"]);
  assert.equal(storage.objects.size, 0);
  assert.match(logged, /Error/);
  assert.doesNotMatch(logged, /Secret/);
});

test("saveUpload: no broken entry if the row was added but the answer lost", async () => {
  assert.equal((await save({}, failing(/^$/, "loses its answer"))).ok, false);
  assert.equal(await countRows(), 0);
  assert.equal(storage.objects.size, 0);
});

test("saveUpload: keeps the file while its row may still be there", async () => {
  for (const batch of ["fails", "loses its answer"] as const) {
    storage.log.length = 0;
    assert.deepEqual(await save({}, failing(/^DELETE/, batch)), {
      ok: false,
      reason: "failed",
    });
    assert.deepEqual(storage.log, ["put"]);
  }
  // the second one's row was added, and it isn't a broken link
  const rows = await db.prepare("SELECT r2_key FROM files").all<{
    r2_key: string;
  }>();
  assert.equal(rows.results.length, 1);
  assert.ok(storage.objects.has(rows.results[0].r2_key));
  assert.match(logged, /Error/);
  assert.doesNotMatch(logged, /Secret/);
});

test("saveUpload: still answers if the file can't be cleared up", async () => {
  storage.bucket.delete = async () => {
    throw new Error("Lost: Secret song");
  };
  assert.deepEqual(await save({}, failing(/^$/, "fails")), {
    ok: false,
    reason: "failed",
  });
  assert.doesNotMatch(logged, /Secret/);
});

test("saveUpload: a song deleted during the upload leaves nothing behind", async () => {
  const put = storage.bucket.put;
  storage.bucket.put = async (...values) => {
    const object = await put(...values);
    assert.equal(await deleteSong(db, storage.bucket, "a", []), "done");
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

const namesOf = async (song = "a") =>
  (await getSong(db, song))!.files.map(({ fileName }) => fileName);

test("saveUpload: a batch keeps its order, whichever file finishes first", async () => {
  await saved({ fileName: "existing.mp3" });
  const batch = crypto.randomUUID();
  const upload = (order: number, groupName = "") =>
    saved({ batch, order, groupName, fileName: `${order}.mp3` });
  await upload(2, "B major");
  await upload(3);
  await upload(0, "A major");
  assert.deepEqual(await namesOf(), [
    "existing.mp3",
    "0.mp3",
    "2.mp3",
    "3.mp3",
  ]);
  // one that failed at first, and one added to the batch later
  await upload(1, "A major");
  await upload(10);
  assert.deepEqual(await namesOf(), [
    "existing.mp3",
    "0.mp3",
    "1.mp3",
    "2.mp3",
    "3.mp3",
    "10.mp3",
  ]);
  const { files } = (await getSong(db, "a"))!;
  assert.equal(new Set(files.map(({ position }) => position)).size, 6);
});

test("saveUpload: two admins' batches at once each keep their order", async () => {
  await saved({ fileName: "existing.mp3" });
  const [one, two] = [crypto.randomUUID(), crypto.randomUUID()];
  await Promise.all(
    [3, 1, 2, 0].flatMap((order) => [
      saved({ batch: one, order, fileName: `one-${order}.mp3` }),
      saved({ batch: two, order, fileName: `two-${order}.mp3` }),
    ]),
  );
  const names = await namesOf();
  assert.equal(names[0], "existing.mp3");
  for (const admin of ["one", "two"]) {
    assert.deepEqual(
      names.filter((name) => name.startsWith(admin)),
      [0, 1, 2, 3].map((order) => `${admin}-${order}.mp3`),
    );
  }
});

test("saveUpload: a late file still fits in after its batch is renumbered", async () => {
  const batch = crypto.randomUUID();
  await saved({ batch, order: 1, fileName: "1.mp3" });
  const last = await saved({ batch, order: 2, fileName: "2.mp3" });
  await saved({ fileName: "someone-else.mp3" });
  assert.ok(await moveFile(db, last, "up"));
  await saved({ batch, order: 0, fileName: "0.mp3" });
  assert.deepEqual(await namesOf(), [
    "0.mp3",
    "2.mp3",
    "1.mp3",
    "someone-else.mp3",
  ]);
});

test("saveUpload: a late track goes by the tracks of its batch, not its scores", async () => {
  await saved({ fileName: "a.mp3", groupName: "A" });
  await saved({ fileName: "b.mp3", groupName: "B" });
  const batch = crypto.randomUUID();
  const score = { batch, order: 1, kind: "score", fileName: "score.pdf" };
  await saved(score);
  // numbers the score before the tracks
  assert.ok(await moveGroup(db, "a", "track", "B", "up"));
  await saved({ batch, order: 0, fileName: "late.mp3" });
  const { files } = (await getSong(db, "a"))!;
  assert.deepEqual(
    files.filter(({ kind }) => kind === "track").map((file) => file.fileName),
    ["b.mp3", "a.mp3", "late.mp3"],
  );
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
  const track = await saved();
  const score = await saved({ kind: "score", fileName: "Score.pdf" });
  const shown = [track, score, "deleted-since"];
  const other = await saved({ songId: "b" });
  const document = await saved({ kind: "document", songId: null });
  assert.equal(await deleteSong(db, storage.bucket, "a", shown), "done");
  assert.equal(await getSong(db, "a"), null);
  const kept = await Promise.all(
    [other, document].map((id) => getFile(db, id)),
  );
  assert.deepEqual(
    [...storage.objects.keys()].sort(),
    kept.map((file) => file!.r2Key).sort(),
  );
  assert.equal(await countRows(), 2);
  assert.equal(await deleteSong(db, storage.bucket, "a", []), "not-found");
});

test("deleteSong: a song without files", async () => {
  assert.equal(await deleteSong(db, storage.bucket, "b", []), "done");
  assert.deepEqual(storage.log, []);
  assert.equal(await getSong(db, "b"), null);
});

test("deleteSong: keeps everything if the song can't be removed", async () => {
  const id = await saved();
  // stops the second of the two deletions
  await db
    .prepare(
      `CREATE TRIGGER keep BEFORE DELETE ON songs
       BEGIN SELECT RAISE(ABORT, 'no'); END`,
    )
    .run();
  await assert.rejects(deleteSong(db, storage.bucket, "a", [id]));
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
  const shown = Array.from({ length: 1001 }, (_, index) => `f${index + 1}`);
  assert.equal(await deleteSong(db, storage.bucket, "a", shown), "done");
  assert.equal(storage.objects.size, 0);
  assert.deepEqual(storage.log, ["delete", "delete"]);
});

test("deleteSong: removes nothing if there is a file the admin wasn't shown", async () => {
  const shown = await saved();
  // finishes uploading just before the song is deleted
  const late: Db = {
    ...db,
    async batch(statements) {
      await saved();
      return db.batch(statements);
    },
  };
  assert.equal(
    await deleteSong(late, storage.bucket, "a", [shown]),
    "files-changed",
  );
  assert.equal((await getSong(db, "a"))?.files.length, 2);
  assert.equal(storage.objects.size, 2);
  assert.ok(!storage.log.includes("delete"));
});
