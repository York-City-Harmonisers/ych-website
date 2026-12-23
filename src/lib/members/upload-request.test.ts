import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { getSong } from "./library.ts";
import type { Db } from "./people.ts";
import { createTestDb } from "./test-db.ts";
import { receiveUpload } from "./upload-request.ts";
import type { UploadBucket } from "./uploads.ts";

let db: Db;
let expected: number[];
let storedSize: number | undefined;

beforeEach(async () => {
  db = createTestDb();
  expected = [];
  storedSize = undefined;
  await db.prepare("INSERT INTO songs (id, title) VALUES ('a', 'A')").run();
});

const bucketFor = (sizeBytes: number): UploadBucket => {
  expected.push(sizeBytes);
  return {
    async put(_key, body) {
      const { byteLength } = await new Response(body).arrayBuffer();
      return { size: storedSize ?? byteLength };
    },
    delete: async () => {},
  };
};

const good = {
  name: "Lead.mp3",
  kind: "track",
  song: "a",
  part: "Lead",
  batch: "0f9ac1f4-5f5c-4f0e-9d3c-3f8a3c0b7a11",
  order: "0",
};

/** Sends a body of five bytes, and says whether any of it was read. */
async function put(
  length: string | null,
  details: Record<string, string> = {},
) {
  let wasRead = false;
  const body = new ReadableStream(
    {
      pull(controller) {
        wasRead = true;
        controller.enqueue(new TextEncoder().encode("hello"));
        controller.close();
      },
    },
    { highWaterMark: 0 },
  );
  const query = new URLSearchParams({ ...good, ...details });
  const request = new Request(`https://example.com/files?${query}`, {
    method: "PUT",
    body,
    headers: length === null ? {} : { "Content-Length": length },
    duplex: "half",
  } as RequestInit);
  const response = await receiveUpload(request, db, bucketFor);
  const answer = (await response.json()) as { ok: boolean; reason?: string };
  return { status: response.status, wasRead, ...answer };
}

test("a good upload: 201, with its details from the address", async () => {
  const { status, ok, wasRead } = await put("5");
  assert.deepEqual([status, ok, wasRead], [201, true, true]);
  assert.deepEqual(expected, [5]);
  const [file] = (await getSong(db, "a"))!.files;
  assert.deepEqual(
    [file.fileName, file.part, file.label, file.sizeBytes],
    ["Lead.mp3", "Lead", null, 5],
  );
});

test("a missing or malformed length: 411, without reading the file", async () => {
  for (const length of [null, "", "abc", "-1", "+5", "1.5", "1e3", "5, 5"]) {
    const { status, ok, wasRead } = await put(length);
    assert.deepEqual([status, ok, wasRead], [411, false, false], `${length}`);
  }
});

test("95 MB is allowed, and a byte more isn't", async () => {
  storedSize = 95_000_000;
  assert.equal((await put("95000000")).status, 201);
  for (const length of ["95000001", "9".repeat(40)]) {
    const { status, reason, wasRead } = await put(length);
    assert.deepEqual([status, reason, wasRead], [413, "size", false]);
  }
});

test("each refusal has its status, and none reads the file", async () => {
  for (const [details, status, reason] of [
    [{ name: "page.html" }, 415, "type"],
    [{ name: "" }, 415, "type"],
    [{ song: "nope" }, 404, "song"],
    [{ song: "" }, 404, "song"],
    [{ kind: "video" }, 400, "details"],
    [{ kind: "recording", song: "", group: "May" }, 400, "details"],
    [{ batch: "" }, 400, "details"],
    [{ order: "" }, 400, "details"],
    [{ order: "x" }, 400, "details"],
    [{ order: "-1" }, 400, "details"],
  ] as [Record<string, string>, number, string][]) {
    const answer = await put("5", details);
    assert.deepEqual(
      [answer.status, answer.reason, answer.wasRead],
      [status, reason, false],
    );
  }
  const empty = await put("0");
  assert.deepEqual([empty.status, empty.reason], [400, "empty"]);
  assert.equal((await getSong(db, "a"))?.files.length, 0);
});

test("a file that arrives short: 500", async (t) => {
  t.mock.method(console, "error", () => {});
  const { status, reason } = await put("6");
  assert.deepEqual([status, reason], [500, "failed"]);
});
