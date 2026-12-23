// Answers a request to upload a file: the file itself as the body, and its
// details in the address.
import type { UploadProblem } from "./files.ts";
import type { Db } from "./people.ts";
import { saveUpload, type UploadBucket } from "./uploads.ts";

const statuses: Record<UploadProblem, number> = {
  type: 415,
  size: 413,
  empty: 400,
  song: 404,
  details: 400,
  failed: 500,
};

/** The file is only read once everything else about it has been checked. */
export async function receiveUpload(
  request: Request,
  db: Db,
  /** Storage that refuses a file of any other size. */
  bucketFor: (sizeBytes: number) => UploadBucket,
): Promise<Response> {
  const length = request.headers.get("Content-Length") ?? "";
  if (!/^\d+$/.test(length))
    return Response.json({ ok: false, reason: "failed" }, { status: 411 });
  const sizeBytes = Number(length);

  const query = new URL(request.url).searchParams;
  const text = (name: string) => query.get(name) ?? "";
  const result = await saveUpload(db, bucketFor(sizeBytes), {
    fileName: text("name"),
    sizeBytes,
    kind: text("kind"),
    songId: text("song") || null,
    part: text("part"),
    label: text("label"),
    groupName: text("group"),
    batch: text("batch"),
    order: /^\d+$/.test(text("order")) ? Number(text("order")) : NaN,
    body: request.body ?? new Blob().stream(),
  });
  return Response.json(result, {
    status: result.ok ? 201 : statuses[result.reason],
  });
}
