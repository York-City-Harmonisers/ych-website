// Adds and deletes the files in the members' area. A file is kept in two
// places: its row in the database, and the file itself in storage (R2). A row
// without its file would be a broken link on a page, where a file without its
// row only takes up space, so storage is always written first and cleared last.
import { fileTypeFor, findFileProblem, type UploadProblem } from "./files.ts";
import { errorLabel } from "./identity.ts";
import { isSongKind, tidyDetails, type FileDetails } from "./library.ts";
import type { Db } from "./people.ts";

/** The part of Cloudflare's R2 that is used here, so tests can stand in for it. */
export interface UploadBucket {
  put(
    key: string,
    body: ReadableStream,
    options: { httpMetadata: { contentType: string } },
  ): Promise<{ size: number }>;
  delete(keys: string | string[]): Promise<void>;
}

export interface UploadInput extends FileDetails {
  fileName: string;
  sizeBytes: number;
  songId: string | null;
  /** A UUID shared by all the files from one visit to the uploader. */
  batch: string;
  /** The file's place in its batch, from 0. */
  order: number;
  body: ReadableStream;
}

const maxOrder = 9999;

/** The most that R2 deletes in one go. */
const maxDeletes = 1000;

export async function saveUpload(
  db: Db,
  bucket: UploadBucket,
  input: UploadInput,
): Promise<{ ok: true; id: string } | { ok: false; reason: UploadProblem }> {
  const { fileName, sizeBytes, songId, batch, order, body } = input;
  const refuse = (reason: UploadProblem) => ({ ok: false as const, reason });

  const problem = findFileProblem(fileName, sizeBytes);
  if (problem) return refuse(problem);
  const details = tidyDetails(input);
  if (
    !details ||
    !Number.isSafeInteger(sizeBytes) ||
    fileName.length > 255 ||
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(batch) ||
    !(Number.isInteger(order) && order >= 0 && order <= maxOrder)
  )
    return refuse("details");
  if (isSongKind(details.kind) !== (songId !== null)) return refuse("song");
  if (songId !== null) {
    const song = await db
      .prepare("SELECT id FROM songs WHERE id = ?")
      .bind(songId)
      .first();
    if (!song) return refuse("song");
  }

  const id = crypto.randomUUID();
  // Files are sent two at a time and can be tried again, so they don't finish
  // in the order they were chosen. The key remembers that order.
  const place = `${batch}/${String(order).padStart(4, "0")}/`;
  const r2Key = `${place}${crypto.randomUUID()}`;
  const { contentType } = fileTypeFor(fileName)!;
  let mayHaveRow = false;
  try {
    const { size } = await bucket.put(r2Key, body, {
      httpMetadata: { contentType },
    });
    if (size !== sizeBytes) throw new RangeError("Not the size it should be");

    // Goes just before the files of its kind and batch chosen after it, which
    // move along to make room, or last if none has arrived yet. "~" sorts after
    // everything in a key. In one batch, so uploads can't disturb each other.
    const sameList = "song_id IS ? AND (song_id IS NOT NULL OR kind = ?)";
    const nextInBatch = `(SELECT min(position) FROM files
      WHERE song_id IS ? AND kind = ? AND r2_key > ? AND r2_key < ?)`;
    const list = [songId, details.kind];
    const next = [...list, `${place}~`, `${batch}/~`];
    mayHaveRow = true;
    await db.batch([
      db
        .prepare(
          `UPDATE files SET position = position + 1
           WHERE ${sameList} AND position >= ${nextInBatch}`,
        )
        .bind(...list, ...next),
      db
        .prepare(
          `INSERT INTO files (id, song_id, kind, part, label, group_name,
             r2_key, file_name, content_type, size_bytes, position)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, coalesce(
             ${nextInBatch} - 1,
             (SELECT max(position) + 1 FROM files WHERE ${sameList}),
             1
           ))`,
        )
        .bind(
          id,
          songId,
          details.kind,
          details.part,
          details.label,
          details.groupName,
          r2Key,
          fileName,
          contentType,
          sizeBytes,
          ...next,
          ...list,
        ),
    ]);
    return { ok: true, id };
  } catch (error) {
    console.error("Upload not saved:", errorLabel(error));
  }

  // The row may have been added even though the answer was lost. Until it is
  // known to be gone the file stays, as a row without one is a broken link.
  if (mayHaveRow) {
    try {
      await db.prepare("DELETE FROM files WHERE id = ?").bind(id).run();
    } catch (error) {
      console.error("Failed upload left in storage:", errorLabel(error));
      return refuse("failed");
    }
  }
  await removeFromStorage(bucket, [r2Key]);
  return refuse("failed");
}

/** False if there is no such file. */
export async function deleteFile(
  db: Db,
  bucket: UploadBucket,
  id: string,
): Promise<boolean> {
  const row = await db
    .prepare("DELETE FROM files WHERE id = ? RETURNING r2_key AS r2Key")
    .bind(id)
    .first<{ r2Key: string }>();
  if (!row) return false;
  await removeFromStorage(bucket, [row.r2Key]);
  return true;
}

/**
 * Deletes a song and all its files, or nothing if it has a file that isn't in
 * `shownIds`: one added since the admin was asked. Checked as it is deleted, so
 * an upload can't finish in between.
 */
export async function deleteSong(
  db: Db,
  bucket: UploadBucket,
  id: string,
  shownIds: string[],
): Promise<"done" | "files-changed" | "not-found"> {
  const [files, songs, remaining] = await db.batch<{ r2Key: string }>([
    db
      .prepare(
        `DELETE FROM files WHERE song_id = ? AND NOT EXISTS (
           SELECT 1 FROM files WHERE song_id = ?
             AND id NOT IN (SELECT value FROM json_each(?))
         ) RETURNING r2_key AS r2Key`,
      )
      .bind(id, id, JSON.stringify(shownIds)),
    db
      .prepare(
        `DELETE FROM songs WHERE id = ?
           AND NOT EXISTS (SELECT 1 FROM files WHERE song_id = songs.id)
         RETURNING id`,
      )
      .bind(id),
    db.prepare("SELECT id FROM songs WHERE id = ?").bind(id),
  ]);
  await removeFromStorage(
    bucket,
    files.results.map(({ r2Key }) => r2Key),
  );
  if (songs.results.length > 0) return "done";
  return remaining.results.length > 0 ? "files-changed" : "not-found";
}

/** Nobody can reach these any more, so a failure is only worth a note. */
async function removeFromStorage(bucket: UploadBucket, keys: string[]) {
  for (let start = 0; start < keys.length; start += maxDeletes) {
    try {
      await bucket.delete(keys.slice(start, start + maxDeletes));
    } catch (error) {
      console.error("Files left in storage:", errorLabel(error));
    }
  }
}
