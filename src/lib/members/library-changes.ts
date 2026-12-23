// What the admin pages for songs, recordings and documents do with a submitted
// form. Uploads go to /members/admin/files instead.
import {
  createSong,
  moveFile,
  moveGroup,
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
  "group-moved": "Moved.",
  "not-moved": "Not moved. It's already first or last.",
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
  /** The file that was changed, or the first in a group that was moved. */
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
      const shownIds = text("files").split(",");
      const result = await deleteSong(db, bucket, songId, shownIds);
      return result === "done"
        ? { code: "deleted", songDeleted: true }
        : { code: result };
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
    case "move-group-up":
    case "move-group-down": {
      const direction = text("action") === "move-group-up" ? "up" : "down";
      const group = text("group") || null;
      return (await moveGroup(db, songId, text("kind"), group, direction))
        ? { code: "group-moved", fileId }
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

/** Where a page goes after a change, to show what happened. */
export function resultAddress(page: string, change: LibraryChange): string {
  const query = new URLSearchParams({ result: change.code });
  if (change.fileId) query.set("at", change.fileId);
  return `${page}?${query}`;
}

export interface LibraryResult {
  message: string;
  /** The file to show it beside, or null for the top of the page. */
  fileId: string | null;
  /** Shown by the heading of that file's group instead. */
  isAboutGroup: boolean;
}

/** What to show for a page's address, or null if it has no code of ours. */
export function findLibraryResult(
  query: URLSearchParams,
  files: { id: string }[],
): LibraryResult | null {
  const code = query.get("result");
  if (code === null || !Object.hasOwn(messages, code)) return null;
  const file = files.find(({ id }) => id === query.get("at"));
  return {
    message: messages[code as LibraryChange["code"]],
    fileId: file?.id ?? null,
    isAboutGroup: code === "group-moved",
  };
}
