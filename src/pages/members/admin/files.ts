// Takes one uploaded file: the file itself as the body, and its details in the
// address. Only admins get here, as the gate (src/middleware.ts) checks first.
import type { APIRoute } from "astro";
import { env, waitUntil } from "cloudflare:workers";
import type { UploadProblem } from "../../../lib/members/files";
import { saveUpload, type UploadBucket } from "../../../lib/members/uploads";

export const prerender = false;

const statuses: Record<UploadProblem, number> = {
  type: 415,
  size: 413,
  empty: 400,
  song: 404,
  details: 400,
  failed: 500,
};

export const PUT: APIRoute = async ({ request, url }) => {
  const length = request.headers.get("Content-Length") ?? "";
  if (!/^\d+$/.test(length))
    return Response.json({ ok: false, reason: "failed" }, { status: 411 });
  const sizeBytes = Number(length);

  const bucket: UploadBucket = {
    // Fails if the file turns out longer or shorter, so part of one is never
    // kept. The file passes straight through, without being held in memory.
    put: (key, body, options) =>
      env.FILES.put(
        key,
        body.pipeThrough(new FixedLengthStream(sizeBytes)),
        options,
      ),
    delete: (keys) => env.FILES.delete(keys),
  };
  const text = (name: string) => url.searchParams.get(name) ?? "";
  const upload = saveUpload(env.DB, bucket, {
    fileName: text("name"),
    sizeBytes,
    kind: text("kind"),
    songId: text("song") || null,
    part: text("part"),
    label: text("label"),
    groupName: text("group"),
    body: request.body ?? new Blob().stream(),
  });
  // Finishes, or clears up, even if the browser stops waiting. Errors are
  // caught in this copy only: the gate handles the other.
  waitUntil(upload.catch(() => {}));

  const result = await upload;
  return Response.json(result, {
    status: result.ok ? 201 : statuses[result.reason],
  });
};
