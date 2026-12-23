import { test } from "node:test";
import assert from "node:assert/strict";
import {
  acceptedTypes,
  contentDisposition,
  describeUploadProblem,
  fileTypeFor,
  findFileProblem,
  parseRange,
  readUploadAnswer,
  servedType,
  serveFile,
  type Bucket,
} from "./files.ts";

test("parseRange: no range, or one to ignore, means the whole file", () => {
  assert.equal(parseRange(null, 1000), null);
  assert.equal(parseRange("bytes=0-1,5-6", 1000), null);
  assert.equal(parseRange("bytes=-", 1000), null);
  assert.equal(parseRange("bytes=5-2", 1000), null);
  assert.equal(parseRange("bytes=a-b", 1000), null);
  assert.equal(parseRange("items=0-1", 1000), null);
});

test("parseRange: a start, an end or both", () => {
  assert.deepEqual(parseRange("bytes=0-", 1000), { offset: 0, length: 1000 });
  assert.deepEqual(parseRange("bytes=0-0", 1000), { offset: 0, length: 1 });
  assert.deepEqual(parseRange("bytes=100-199", 1000), {
    offset: 100,
    length: 100,
  });
  assert.deepEqual(parseRange("bytes=900-5000", 1000), {
    offset: 900,
    length: 100,
  });
  assert.deepEqual(parseRange("bytes=-500", 1000), {
    offset: 500,
    length: 500,
  });
  assert.deepEqual(parseRange("bytes=-5000", 1000), {
    offset: 0,
    length: 1000,
  });
});

test("parseRange: nothing to send is unsatisfiable", () => {
  assert.equal(parseRange("bytes=1000-", 1000), "unsatisfiable");
  assert.equal(parseRange("bytes=-0", 1000), "unsatisfiable");
  assert.equal(parseRange("bytes=0-", 0), "unsatisfiable");
});

test("fileTypeFor: types that open in the browser", () => {
  const expected = {
    "Bass.MP3": "audio/mpeg",
    "a.m4a": "audio/mp4",
    "a.wav": "audio/wav",
    "a.b.pdf": "application/pdf",
    "a.jpg": "image/jpeg",
    "a.jpeg": "image/jpeg",
    "a.png": "image/png",
    "a.webp": "image/webp",
  };
  for (const [name, contentType] of Object.entries(expected)) {
    assert.deepEqual(fileTypeFor(name), { contentType, inline: true }, name);
  }
});

test("fileTypeFor: types that are only downloaded", () => {
  const office = "application/vnd.openxmlformats-officedocument";
  const expected = {
    "a.doc": "application/msword",
    "a.docx": `${office}.wordprocessingml.document`,
    "a.xls": "application/vnd.ms-excel",
    "a.xlsx": `${office}.spreadsheetml.sheet`,
    "a.ppt": "application/vnd.ms-powerpoint",
    "a.pptx": `${office}.presentationml.presentation`,
    "a.txt": "text/plain",
  };
  for (const [name, contentType] of Object.entries(expected)) {
    assert.deepEqual(fileTypeFor(name), { contentType, inline: false }, name);
  }
});

test("fileTypeFor: anything else is refused", () => {
  for (const name of [
    "page.html",
    "logo.svg",
    "no-extension",
    "mp3",
    "a.mp3.html",
    "a.constructor",
    "",
  ]) {
    assert.equal(fileTypeFor(name), null, name);
  }
});

test("servedType: a stored type we don't accept is a plain download", () => {
  assert.deepEqual(servedType("audio/mpeg"), {
    contentType: "audio/mpeg",
    inline: true,
  });
  assert.deepEqual(servedType("application/msword"), {
    contentType: "application/msword",
    inline: false,
  });
  for (const type of ["text/html", "image/svg+xml", "audio/mpeg\r\nX: y", ""]) {
    assert.deepEqual(servedType(type), {
      contentType: "application/octet-stream",
      inline: false,
    });
  }
});

test("contentDisposition: keeps any file name, with a plain fallback", () => {
  assert.equal(
    contentDisposition('Noël "live" 🎵.mp3', false),
    "attachment; filename=\"No_l _live_ _.mp3\"; filename*=UTF-8''No%C3%ABl%20%22live%22%20%F0%9F%8E%B5.mp3",
  );
  assert.equal(
    contentDisposition("Score.pdf", true),
    "inline; filename=\"Score.pdf\"; filename*=UTF-8''Score.pdf",
  );
});

test("contentDisposition: nothing in a name can break out of the header", () => {
  assert.equal(
    contentDisposition("a\\b\r\nX: 50% (it's *).mp3", false),
    "attachment; filename=\"a_b__X: 50_ (it's *).mp3\"; filename*=UTF-8''a%5Cb%0D%0AX%3A%2050%25%20%28it%27s%20%2A%29.mp3",
  );
  assert.doesNotThrow(() => contentDisposition("\ud83c.mp3", false));
});

const track = {
  r2Key: "key-1",
  fileName: "Bass.mp3",
  contentType: "audio/mpeg",
};

/** A bucket holding "0123456789" as key-1, which notes what is read from it. */
function createBucket() {
  const reads: unknown[] = [];
  const bucket: Bucket = {
    async head(key) {
      return key === "key-1"
        ? { size: 10, etag: "abc", httpEtag: '"abc"' }
        : null;
    },
    async get(_key, { range }) {
      reads.push(range);
      const { offset, length } = range ?? { offset: 0, length: 10 };
      const text = "0123456789".slice(offset, offset + length);
      return { body: new Response(text).body! };
    },
  };
  return { bucket, reads };
}

const ask = (headers: HeadersInit = {}, url = "", method = "GET") =>
  new Request(`https://example.com/members/files/1${url}`, { method, headers });

test("serveFile: the whole file", async () => {
  const { bucket } = createBucket();
  const response = await serveFile(ask(), track, bucket);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "0123456789");
  assert.deepEqual(Object.fromEntries(response.headers), {
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=3600",
    "content-disposition":
      "inline; filename=\"Bass.mp3\"; filename*=UTF-8''Bass.mp3",
    "content-length": "10",
    "content-type": "audio/mpeg",
    etag: '"abc"',
    "x-content-type-options": "nosniff",
  });
});

test("serveFile: reads only the part asked for", async () => {
  const { bucket, reads } = createBucket();
  const response = await serveFile(ask({ Range: "bytes=2-4" }), track, bucket);
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("Content-Range"), "bytes 2-4/10");
  assert.equal(response.headers.get("Content-Length"), "3");
  assert.equal(await response.text(), "234");
  assert.deepEqual(reads, [{ offset: 2, length: 3 }]);
});

test("serveFile: a range past the end", async () => {
  const { bucket, reads } = createBucket();
  const response = await serveFile(ask({ Range: "bytes=10-" }), track, bucket);
  assert.equal(response.status, 416);
  assert.equal(response.headers.get("Content-Range"), "bytes */10");
  assert.equal(response.headers.get("Accept-Ranges"), "bytes");
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.deepEqual(reads, []);
});

test("serveFile: If-Range only allows a part of the same version", async () => {
  const { bucket } = createBucket();
  const status = async (ifRange: string) =>
    (
      await serveFile(
        ask({ Range: "bytes=2-4", "If-Range": ifRange }),
        track,
        bucket,
      )
    ).status;
  assert.equal(await status('"abc"'), 206);
  assert.equal(await status('"old"'), 200);
  assert.equal(await status('W/"abc"'), 200);
  assert.equal(await status("Wed, 23 Dec 2026 12:00:00 GMT"), 200);
});

test("serveFile: If-None-Match saves sending the same version again", async () => {
  const { bucket, reads } = createBucket();
  const get = (value: string) =>
    serveFile(ask({ "If-None-Match": value }), track, bucket);
  for (const value of ['"abc"', 'W/"abc"', '"old", "abc"', "*"]) {
    const response = await get(value);
    assert.equal(response.status, 304, value);
    assert.equal(response.body, null);
    assert.equal(response.headers.get("ETag"), '"abc"');
    assert.equal(
      response.headers.get("Cache-Control"),
      "private, max-age=3600",
    );
  }
  assert.deepEqual(reads, []);
  assert.equal((await get('"old"')).status, 200);
});

test("serveFile: HEAD describes the whole file without reading it", async () => {
  const { bucket, reads } = createBucket();
  const response = await serveFile(
    ask({ Range: "bytes=2-4" }, "", "HEAD"),
    track,
    bucket,
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Length"), "10");
  assert.equal(response.body, null);
  assert.deepEqual(reads, []);
});

test("serveFile: ?download, and types that can't be shown, are attachments", async () => {
  const { bucket } = createBucket();
  const disposition = async (url: string, contentType: string) =>
    (
      await serveFile(ask({}, url), { ...track, contentType }, bucket)
    ).headers.get("Content-Disposition");
  assert.match((await disposition("", "audio/mpeg"))!, /^inline;/);
  assert.match((await disposition("?download", "audio/mpeg"))!, /^attachment;/);
  assert.match((await disposition("", "text/plain"))!, /^attachment;/);
  assert.match((await disposition("", "text/html"))!, /^attachment;/);
});

test("serveFile: 404 when the row or the object is missing", async () => {
  const { bucket } = createBucket();
  const missing: Bucket[] = [
    { ...bucket, head: async () => null },
    // removed, or replaced, between the two calls
    { ...bucket, get: async () => null },
    { ...bucket, get: async () => ({}) },
  ];
  const responses = [
    await serveFile(ask(), null, bucket),
    ...(await Promise.all(missing.map((b) => serveFile(ask(), track, b)))),
  ];
  for (const response of responses) {
    assert.equal(response.status, 404);
    assert.match(await response.text(), /We can't find this file\./);
    // Left to the gate, which doesn't let it be stored.
    assert.equal(response.headers.get("Cache-Control"), null);
  }
});

test("findFileProblem: the type, then the size", () => {
  assert.equal(findFileProblem("a.mp3", 1), null);
  assert.equal(findFileProblem("a.mp3", 95_000_000), null);
  assert.equal(findFileProblem("a.mp3", 95_000_001), "size");
  assert.equal(findFileProblem("a.mp3", 0), "empty");
  assert.equal(findFileProblem("a.html", 95_000_001), "type");
});

test("describeUploadProblem: suggests an MP3 only for audio", () => {
  const large = "This file is over 95 MB.";
  assert.equal(
    describeUploadProblem("size", "take.wav"),
    `${large} Try exporting it as an MP3.`,
  );
  assert.equal(describeUploadProblem("size", "score.pdf"), large);
  assert.equal(
    describeUploadProblem("type", "page.html"),
    "This file type isn't supported.",
  );
});

test("acceptedTypes: every one of them is a type we take", () => {
  assert.ok(acceptedTypes.includes(".mp3"));
  for (const extension of acceptedTypes) {
    assert.ok(fileTypeFor(`file${extension}`), extension);
  }
});

test("readUploadAnswer: only our own answer means it was saved", () => {
  assert.equal(readUploadAnswer(201, '{"ok":true,"id":"1"}'), "saved");
  assert.equal(readUploadAnswer(415, '{"ok":false,"reason":"type"}'), "type");
  assert.equal(readUploadAnswer(404, '{"ok":false,"reason":"song"}'), "song");
  for (const [status, text] of [
    // a sign-in page, once the session has ended
    [200, "<!doctype html><title>Sign in</title>"],
    [200, ""],
    [200, "null"],
    [200, '"ok"'],
    [200, "{}"],
    [200, '{"ok":"yes"}'],
    [201, '{"ok":true}'],
    [500, '{"ok":true,"id":"1"}'],
    [0, ""],
    [403, "Only admins can see this page."],
    [400, '{"ok":false,"reason":"toString"}'],
  ] as const) {
    assert.equal(readUploadAnswer(status, text), "failed", text);
  }
});
