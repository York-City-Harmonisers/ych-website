import { test } from "node:test";
import assert from "node:assert/strict";
import { keepPrivate, refuse } from "./responses.ts";

test("keepPrivate: adds noindex and no-store", async () => {
  const response = keepPrivate(new Response("hello", { status: 201 }));
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("X-Robots-Tag"), "noindex");
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(await response.text(), "hello");
});

test("keepPrivate: leaves a route's own private Cache-Control alone", () => {
  const response = keepPrivate(
    new Response(null, { headers: { "Cache-Control": "private" } }),
  );
  assert.equal(response.headers.get("Cache-Control"), "private");
  assert.equal(response.headers.get("X-Robots-Tag"), "noindex");
});

test("keepPrivate: lets a route's files be kept by the browser only", () => {
  const cacheControl = (value: string) =>
    keepPrivate(
      new Response(null, { headers: { "Cache-Control": value } }),
    ).headers.get("Cache-Control");
  assert.equal(cacheControl("private, max-age=3600"), "private, max-age=3600");
  for (const value of [
    "public, max-age=3600",
    "max-age=3600",
    "",
    "private, public",
    "private, s-maxage=3600",
    'private="set-cookie", max-age=3600',
    "not-private",
  ]) {
    assert.equal(cacheControl(value), "private, no-store", value);
  }
});

test("keepPrivate: removes the headers that only Cloudflare's cache reads", () => {
  const { headers } = keepPrivate(
    new Response(null, {
      headers: {
        "Cache-Control": "private, max-age=3600",
        "CDN-Cache-Control": "public, max-age=3600",
        "Cloudflare-CDN-Cache-Control": "max-age=3600",
      },
    }),
  );
  assert.equal(headers.get("CDN-Cache-Control"), null);
  assert.equal(headers.get("Cloudflare-CDN-Cache-Control"), null);
  assert.equal(headers.get("Cache-Control"), "private, max-age=3600");
});

test("keepPrivate: can change the status, keeping other headers", () => {
  const response = keepPrivate(
    new Response("page", { headers: { "Content-Type": "text/html" } }),
    403,
  );
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("Content-Type"), "text/html");
});

test("keepPrivate: works when the response's headers can't be changed", () => {
  const response = keepPrivate(
    Response.redirect("https://example.com/members", 303),
  );
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "https://example.com/members");
  assert.equal(response.headers.get("X-Robots-Tag"), "noindex");
});

test("refuse: a page with a way back and the private headers", async () => {
  const response = refuse(503, "Not available.");
  assert.equal(response.status, 503);
  assert.equal(
    response.headers.get("Content-Type"),
    "text/html; charset=utf-8",
  );
  assert.equal(response.headers.get("X-Robots-Tag"), "noindex");
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  const page = await response.text();
  assert.match(page, /<h1>Not available\.<\/h1>/);
  assert.match(page, /<a href="\/members">/);
});
