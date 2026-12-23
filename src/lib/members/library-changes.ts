// What the admin pages for songs, recordings and documents do with a submitted
// form. Uploads go to /members/admin/files instead.
import {
  createSong,
  getSong,
  moveFile,
  updateFile,
  updateSong,
} from "./library.ts";
import type { Db } from "./people.ts";
import { deleteFile, deleteSong, type UploadBucket } from "./uploads.ts";

// The codes go in the page's address, so they must never name a song or file.
const messages = {
  added: "Added. You can upload its files now.",
  saved: "Saved.",
  moved: "Moved.",
  "not-moved": "Not moved. It's already at the end of its group.",
  deleted: "Deleted.",
  "files-changed":
    "Not deleted. This song's files have changed, so check them first.",
  "invalid-song": "Not saved. Enter a title.",
  "invalid-file": "Not saved. Check the file's details, then try again.",
  "not-found": "That isn't in the library any more.",
  "unknown-action": "Nothing was changed. Try again.",
};

export interface LibraryChange {
  code: keyof typeof messages;
  /** The song just added. */
  songId?: string;
  /** The file that was changed, to go back to it on the page. */
  fileId?: string;
  songDeleted?: true;
}

/** Makes the change a form asks for. */
export async function applyLibraryChange(
  db: Db,
  bucket: UploadBucket,
  form: FormData,
): Promise<LibraryChange> {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  const songId = text("song");
  const fileId = text("file");
  const song = {
    title: text("title"),
    credit: text("credit"),
    notes: text("notes"),
    isCurrent: form.has("current"),
  };

  switch (text("action")) {
    case "add-song": {
      const id = await createSong(db, song);
      return id ? { code: "added", songId: id } : { code: "invalid-song" };
    }
    case "save-song": {
      const result = await updateSong(db, songId, song);
      if (result === "invalid") return { code: "invalid-song" };
      return { code: result === "done" ? "saved" : result };
    }
    case "delete-song": {
      const found = await getSong(db, songId);
      if (!found) return { code: "not-found" };
      // Files may have been added since the page asked about deleting them.
      if (String(found.files.length) !== text("files"))
        return { code: "files-changed" };
      return (await deleteSong(db, bucket, songId))
        ? { code: "deleted", songDeleted: true }
        : { code: "not-found" };
    }
    case "save-file": {
      const result = await updateFile(db, fileId, {
        kind: text("kind"),
        part: text("part"),
        label: text("label"),
        groupName: text("group"),
      });
      if (result === "done") return { code: "saved", fileId };
      return { code: result === "invalid" ? "invalid-file" : result };
    }
    case "move-up":
    case "move-down": {
      const direction = text("action") === "move-up" ? "up" : "down";
      return (await moveFile(db, fileId, direction))
        ? { code: "moved", fileId }
        : { code: "not-moved" };
    }
    case "delete-file":
      return {
        code: (await deleteFile(db, bucket, fileId)) ? "deleted" : "not-found",
      };
    default:
      return { code: "unknown-action" };
  }
}

export function deleteSongQuestion(title: string, fileCount: number): string {
  const files =
    fileCount === 0
      ? ""
      : ` and its ${fileCount === 1 ? "1 file" : `${fileCount} files`}`;
  return `Delete ${title}${files}? This can't be undone.`;
}

/** What to show for a code from the page's address, or null if it isn't ours. */
export function describeLibraryResult(code: string | null): string | null {
  return code !== null && Object.hasOwn(messages, code)
    ? messages[code as LibraryChange["code"]]
    : null;
}
