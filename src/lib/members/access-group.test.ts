import test from "node:test";
import assert from "node:assert/strict";
import { syncAccessGroup } from "./access-group.ts";

const config = { accountId: "acc", groupId: "grp", token: "test-token" };
const emails = ["a@example.com", "b@example.com"];

/** Stands in for fetch, so nothing here reaches Cloudflare. */
function fakeFetcher(answer: () => Response) {
  const requests: Request[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    requests.push(new Request(input, init));
    return answer();
  };
  return { fetcher, requests };
}

test("replaces the group's whole list", async () => {
  const { fetcher, requests } = fakeFetcher(() =>
    Response.json({ success: true }),
  );
  assert.equal(await syncAccessGroup(emails, config, fetcher), true);

  assert.equal(requests.length, 1);
  const [request] = requests;
  assert.equal(request.method, "PUT");
  assert.equal(
    request.url,
    "https://api.cloudflare.com/client/v4/accounts/acc/access/groups/grp",
  );
  assert.equal(request.headers.get("Authorization"), "Bearer test-token");
  assert.equal(request.headers.get("Content-Type"), "application/json");
  assert.deepEqual(await request.json(), {
    name: "Members",
    include: [
      { email: { email: "a@example.com" } },
      { email: { email: "b@example.com" } },
    ],
  });
});

const failures: [string, () => Response, string][] = [
  [
    "a 500",
    () => Response.json({ success: true }, { status: 500 }),
    "HTTP 500",
  ],
  [
    "success: false",
    () =>
      Response.json({
        success: false,
        errors: [{ code: 1, message: "a@example.com is wrong" }],
      }),
    "HTTP 200",
  ],
  ["an answer that isn't JSON", () => new Response("oops"), "SyntaxError"],
  [
    "a network error",
    () => {
      throw new TypeError("couldn't send a@example.com");
    },
    "TypeError",
  ],
];

for (const [name, answer, label] of failures) {
  test(`gives false for ${name}, logging only a safe label`, async (t) => {
    const log = t.mock.method(console, "error", () => {});
    const { fetcher } = fakeFetcher(answer);
    assert.equal(await syncAccessGroup(emails, config, fetcher), false);
    assert.deepEqual(
      log.mock.calls.map((call) => call.arguments),
      [["Access group not updated:", label]],
    );
  });
}

test("gives up after 10 seconds", async (t) => {
  t.mock.method(console, "error", () => {});
  const timeout = t.mock.method(AbortSignal, "timeout", () =>
    AbortSignal.abort(),
  );
  const fetcher: typeof fetch = async (_input, init) => {
    init?.signal?.throwIfAborted();
    return Response.json({ success: true });
  };
  assert.equal(await syncAccessGroup(emails, config, fetcher), false);
  assert.deepEqual(timeout.mock.calls[0].arguments, [10_000]);
});

// An empty list would lock everyone out, admins included.
test("makes no request for an empty list", async (t) => {
  t.mock.method(console, "error", () => {});
  const { fetcher, requests } = fakeFetcher(() =>
    Response.json({ success: true }),
  );
  assert.equal(await syncAccessGroup([], config, fetcher), false);
  assert.equal(requests.length, 0);
});

test("makes no request without a token", async (t) => {
  t.mock.method(console, "error", () => {});
  const { fetcher, requests } = fakeFetcher(() =>
    Response.json({ success: true }),
  );
  const noToken = { ...config, token: "" };
  assert.equal(await syncAccessGroup(emails, noToken, fetcher), false);
  assert.equal(requests.length, 0);
});
