import { test } from "node:test";
import assert from "node:assert/strict";
import { photoSize } from "./photos.ts";

test("photoSize returns the known size of a photograph", () => {
  assert.deepEqual(photoSize("/nick.jpg"), { width: 574, height: 575 });
});

test("photoSize returns no size for an unknown file", () => {
  assert.deepEqual(photoSize("/missing.jpg"), {});
});
