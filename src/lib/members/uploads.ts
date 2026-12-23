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
  body: ReadableStream;
}

/** The most that R2 deletes in one go. */
const maxDeletes = 1000;

export async function saveUpload(
  db: Db,
  bucket: UploadBucket,
  input: UploadInput,
): Promise<{ ok: true; id: string } | { ok: false; reason: UploadProblem }> {
  const { fileName, sizeBytes, songId, body } = input;
  const refuse = (reason: UploadProblem) => ({ ok: false as const, reason });

  const problem = findFileProblem(fileName, sizeBytes);
  if (problem) return refuse(problem);
  const details = tidyDetails(input);
  if (!details || !Number.isSafeInteger(sizeBytes) || fileName.length > 255)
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
  const r2Key = crypto.randomUUID();
  const { contentType } = fileTypeFor(fileName)!;
  try {
    const { size } = await bucket.put(r2Key, body, {
      httpMetadata: { contentType },
    });
    if (size !== sizeBytes) throw new RangeError("Not the size it should be");
    // The place is worked out as the row is added, so files added at the same
    // time don't get the same one.
    await db
      .prepare(
        `INSERT INTO files (id, song_id, kind, part, label, group_name,
           r2_key, file_name, content_type, size_bytes, position)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (
           SELECT coalesce(max(position), 0) + 1 FROM files
           WHERE song_id IS ? AND (song_id IS NOT NULL OR kind = ?)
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
        songId,
        details.kind,
      )
      .run();
    return { ok: true, id };
  } catch (error) {
    console.error("Upload not saved:", errorLabel(error));
  }

  // The row may have been added even though the answer was lost.
  try {
    await db.prepare("DELETE FROM files WHERE id = ?").bind(id).run();
  } catch (error) {
    console.error("Failed upload's row not removed:", errorLabel(error));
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

/** Deletes a song and all its files. False if there is no such song. */
export async function deleteSong(
  db: Db,
  bucket: UploadBucket,
  id: string,
): Promise<boolean> {
  const [files, songs] = await db.batch<{ r2Key: string }>([
    db
      .prepare("DELETE FROM files WHERE song_id = ? RETURNING r2_key AS r2Key")
      .bind(id),
    db.prepare("DELETE FROM songs WHERE id = ? RETURNING id").bind(id),
  ]);
  await removeFromStorage(
    bucket,
    files.results.map(({ r2Key }) => r2Key),
  );
  return songs.results.length > 0;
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
