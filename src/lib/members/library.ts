// The songs and files in the members' area. The song list's search also runs
// in the browser, so import nothing here that only works on the server.
import { UK_TIME_ZONE } from "../events.ts";
import type { Db } from "./people.ts";

export interface Song {
  id: string;
  title: string;
  credit: string | null;
  notes: string | null;
  isCurrent: boolean;
}

export interface LibraryFile {
  id: string;
  songId: string | null;
  kind: "track" | "score" | "recording" | "document";
  part: string | null;
  label: string | null;
  /** A set of tracks, or the date of a recording's rehearsal: "2026-04-28". */
  groupName: string | null;
  position: number;
  r2Key: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

type SongRow = Omit<Song, "isCurrent"> & { isCurrent: number };

const selectSongs =
  "SELECT id, title, credit, notes, is_current AS isCurrent FROM songs";
const selectFiles = `SELECT id, song_id AS songId, kind, part, label,
  group_name AS groupName, position, r2_key AS r2Key, file_name AS fileName,
  content_type AS contentType, size_bytes AS sizeBytes FROM files`;

// Row IDs go up as files are added, so they settle ties.
const newestFirst = {
  // Anything that isn't a real date goes after everything that is.
  recording: `coalesce(date(group_name) = group_name, 0) DESC,
    group_name DESC, position, rowid`,
  document: "created_at DESC, rowid DESC",
};

function toSong(row: SongRow): Song {
  return { ...row, isCurrent: row.isCurrent === 1 };
}

/** Current songs first, then by title. */
export async function listSongs(db: Db): Promise<Song[]> {
  const { results } = await db
    .prepare(
      `${selectSongs} ORDER BY is_current DESC, title COLLATE NOCASE, rowid`,
    )
    .all<SongRow>();
  return results.map(toSong);
}

export async function getSong(
  db: Db,
  id: string,
): Promise<{ song: Song; files: LibraryFile[] } | null> {
  const row = await db
    .prepare(`${selectSongs} WHERE id = ?`)
    .bind(id)
    .first<SongRow>();
  if (!row) return null;
  const { results: files } = await db
    .prepare(`${selectFiles} WHERE song_id = ? ORDER BY position, rowid`)
    .bind(id)
    .all<LibraryFile>();
  return { song: toSong(row), files };
}

/** Newest first. Recordings go by rehearsal, and in order within each one. */
export async function listFiles(
  db: Db,
  kind: "recording" | "document",
): Promise<LibraryFile[]> {
  const { results } = await db
    .prepare(`${selectFiles} WHERE kind = ? ORDER BY ${newestFirst[kind]}`)
    .bind(kind)
    .all<LibraryFile>();
  return results;
}

export async function getFile(db: Db, id: string): Promise<LibraryFile | null> {
  return db
    .prepare(`${selectFiles} WHERE id = ?`)
    .bind(id)
    .first<LibraryFile>();
}

/** Files by group, with the groups in order of first appearance. */
export function groupFiles(
  files: LibraryFile[],
): { name: string | null; files: LibraryFile[] }[] {
  const groups = new Map<string | null, LibraryFile[]>();
  for (const file of files) {
    const group = groups.get(file.groupName);
    if (group) group.push(file);
    else groups.set(file.groupName, [file]);
  }
  return [...groups].map(([name, files]) => ({ name, files }));
}

/** What to call a file on a page, such as "Lead, predominant". */
export function describeFile(file: LibraryFile): string {
  return [file.part, file.label].filter(Boolean).join(", ") || file.fileName;
}

/** As describeFile, with its group, such as "Lead, predominant, A major". */
export function describeFileInGroup(file: LibraryFile): string {
  const group = file.groupName && formatRehearsal(file.groupName);
  return [describeFile(file), group].filter(Boolean).join(", ");
}

/** Whether this is a real day, written in full: "2026-04-28". */
export function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T12:00:00Z`);
  // "2026-02-30" is either refused or moved on into March.
  return !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(text);
}

/** "2026-04-28" as "28 April 2026". Anything but a date is left as it is. */
export function formatRehearsal(groupName: string): string {
  if (!isDate(groupName)) return groupName;
  const date = new Date(`${groupName}T12:00:00Z`);
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: UK_TIME_ZONE,
  });
}

/** Whether every word typed is somewhere in the song's title or credit. */
export function matchesSearch(
  song: Pick<Song, "title" | "credit">,
  query: string,
): boolean {
  const text = simplify(`${song.title} ${song.credit ?? ""}`);
  return simplify(query)
    .split(" ")
    .every((word) => text.includes(word));
}

/** Without case, accents or punctuation, so "cant" finds "Can't". */
function simplify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\p{M}'’‘ʼ`]/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
