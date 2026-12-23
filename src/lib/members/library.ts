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

/** What an admin types about a song. */
export interface SongInput {
  title: string;
  credit: string;
  notes: string;
  isCurrent: boolean;
}

/** What an admin types about a file. */
export interface FileDetails {
  kind: string;
  part: string;
  label: string;
  groupName: string;
}

/** The longest text an admin can save, also set on the pages' text boxes. */
export const maxLengths = { title: 200, credit: 200, notes: 5000, detail: 100 };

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

/** The new song's ID, or null if its title is missing or anything is too long. */
export async function createSong(
  db: Db,
  input: SongInput,
): Promise<string | null> {
  const song = tidySong(input);
  if (!song) return null;
  const id = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO songs (id, title, credit, notes, is_current) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(id, song.title, song.credit, song.notes, song.isCurrent)
    .run();
  return id;
}

export async function updateSong(
  db: Db,
  id: string,
  input: SongInput,
): Promise<"done" | "invalid" | "not-found"> {
  const song = tidySong(input);
  if (!song) return "invalid";
  const { meta } = await db
    .prepare(
      "UPDATE songs SET title = ?, credit = ?, notes = ?, is_current = ? WHERE id = ?",
    )
    .bind(song.title, song.credit, song.notes, song.isCurrent, id)
    .run();
  return meta.changes ? "done" : "not-found";
}

function tidySong({ title, credit, notes, isCurrent }: SongInput) {
  const song = {
    title: tidyLine(title),
    credit: tidyLine(credit),
    // Forms send each new line as two characters.
    notes: notes.replace(/\r\n?/g, "\n").trim() || null,
    isCurrent: isCurrent ? 1 : 0,
  };
  const fits =
    (song.title ?? "").length <= maxLengths.title &&
    (song.credit ?? "").length <= maxLengths.credit &&
    (song.notes ?? "").length <= maxLengths.notes;
  return song.title && fits ? song : null;
}

/** One line of text without stray spaces, or null if nothing is left. */
function tidyLine(text: string): string | null {
  return text.replace(/[\s\p{Cc}]+/gu, " ").trim() || null;
}

/**
 * Changes what a file is called and where it is listed, not the file itself. In
 * a new group it goes last, or keeps its place if nothing else is there yet, so
 * that the groups stay in the same order.
 */
export async function updateFile(
  db: Db,
  id: string,
  input: FileDetails,
): Promise<"done" | "invalid" | "not-found"> {
  const details = tidyDetails(input);
  if (!details) return "invalid";
  const file = await getFile(db, id);
  if (!file) return "not-found";
  const fits = file.songId ? isSongKind(input.kind) : input.kind === file.kind;
  if (!fits) return "invalid";
  const { meta } = await db
    .prepare(
      `UPDATE files SET kind = ?, part = ?, label = ?, group_name = ?,
         position = CASE WHEN kind = ? AND group_name IS ? THEN position
           ELSE max(position, coalesce(
             (SELECT max(other.position) + 1 FROM files AS other
              WHERE other.song_id IS files.song_id AND other.id <> files.id
                AND other.kind = ? AND other.group_name IS ?),
             position
           )) END
       WHERE id = ?`,
    )
    .bind(
      details.kind,
      details.part,
      details.label,
      details.groupName,
      details.kind,
      details.groupName,
      details.kind,
      details.groupName,
      id,
    )
    .run();
  return meta.changes ? "done" : "not-found";
}

/** Whether files of this kind belong to a song. */
export function isSongKind(kind: string): boolean {
  return kind === "track" || kind === "score";
}

/** A file's details ready to save, or null if they can't be. */
export function tidyDetails({ kind, part, label, groupName }: FileDetails) {
  if (!isSongKind(kind) && kind !== "recording" && kind !== "document")
    return null;
  const details = {
    kind,
    part: tidyLine(part),
    label: tidyLine(label),
    groupName: tidyLine(groupName),
  };
  const texts = [details.part, details.label, details.groupName];
  if (texts.some((text) => (text ?? "").length > maxLengths.detail))
    return null;
  // Recordings are listed by the date of their rehearsal.
  if (kind === "recording" && !isDate(details.groupName ?? "")) return null;
  return details;
}

/**
 * Swaps a file with the one before or after it in its group. False if there
 * isn't one. One statement, so moves made at once can't mix up the order. It
 * renumbers the whole song, or all recordings, as files may share a place.
 */
export async function moveFile(
  db: Db,
  id: string,
  direction: "up" | "down",
): Promise<boolean> {
  const [neighbour, opposite] =
    direction === "up" ? ["lag", "lead"] : ["lead", "lag"];
  const { meta } = await db
    .prepare(
      `WITH placed AS (
        SELECT files.id, files.kind, files.group_name, moving.id AS moving_id,
          row_number() OVER (ORDER BY files.position, files.rowid) AS place
        FROM files JOIN files AS moving
          ON files.song_id IS moving.song_id
          AND (files.song_id IS NOT NULL OR files.kind = moving.kind)
        WHERE moving.id = ?
      ), neighbours AS (
        SELECT id, moving_id, place,
          ${neighbour}(place) OVER in_group AS new_place,
          ${opposite}(id) OVER in_group AS opposite_id,
          ${opposite}(place) OVER in_group AS opposite_place
        FROM placed
        WINDOW in_group AS (PARTITION BY kind, group_name ORDER BY place)
      )
      UPDATE files SET position = CASE
          WHEN files.id = moving_id THEN new_place
          WHEN opposite_id = moving_id THEN opposite_place
          ELSE place
        END
      FROM neighbours
      WHERE files.id = neighbours.id AND EXISTS (
        SELECT 1 FROM neighbours WHERE id = moving_id AND new_place IS NOT NULL
      )`,
    )
    .bind(id)
    .run();
  return meta.changes > 0;
}

/**
 * Swaps a whole group with the one before or after it, among the song's groups
 * of the same kind. False if there isn't one. As moveFile, it is one statement
 * that renumbers the song. That also brings each group's files together.
 */
export async function moveGroup(
  db: Db,
  songId: string,
  kind: string,
  groupName: string | null,
  direction: "up" | "down",
): Promise<boolean> {
  const { meta } = await db
    .prepare(
      `WITH placed AS (
        SELECT id, kind, group_name,
          row_number() OVER (ORDER BY position, rowid) AS place
        FROM files WHERE song_id = ?
      ), ranked AS (
        SELECT kind, group_name,
          row_number() OVER (PARTITION BY kind ORDER BY min(place)) AS rank
        FROM placed GROUP BY kind, group_name
      ), moving AS (
        SELECT kind, rank, rank + ? AS new_rank
        FROM ranked WHERE kind = ? AND group_name IS ?
      ), ordered AS (
        SELECT placed.id, row_number() OVER (ORDER BY placed.kind, CASE
            WHEN placed.kind <> moving.kind THEN ranked.rank
            WHEN ranked.rank = moving.rank THEN moving.new_rank
            WHEN ranked.rank = moving.new_rank THEN moving.rank
            ELSE ranked.rank
          END, placed.place) AS new_place
        FROM placed JOIN moving JOIN ranked
          ON ranked.kind = placed.kind
          AND ranked.group_name IS placed.group_name
        WHERE EXISTS (
          SELECT 1 FROM ranked AS neighbour
          WHERE neighbour.kind = moving.kind
            AND neighbour.rank = moving.new_rank
        )
      )
      UPDATE files SET position = new_place
      FROM ordered WHERE files.id = ordered.id`,
    )
    .bind(songId, direction === "up" ? -1 : 1, kind, groupName)
    .run();
  return meta.changes > 0;
}

/** What songs' files already use, to suggest while typing. */
export async function listSuggestions(
  db: Db,
): Promise<{ parts: string[]; labels: string[]; groups: string[] }> {
  const [parts, labels, groups] = await db.batch<{ text: string }>(
    ["part", "label", "group_name"].map((column) =>
      db.prepare(
        `SELECT DISTINCT ${column} AS text FROM files
         WHERE song_id IS NOT NULL AND ${column} IS NOT NULL
         ORDER BY ${column} COLLATE NOCASE, ${column}`,
      ),
    ),
  );
  const texts = ({ results }: { results: { text: string }[] }) =>
    results.map(({ text }) => text);
  return {
    parts: texts(parts),
    labels: texts(labels),
    groups: texts(groups),
  };
}

/** A song's files as they are listed on its page: tracks, then scores. */
export function songFileLists(files: LibraryFile[]) {
  return [
    { kind: "track", heading: "Learning tracks" },
    { kind: "score", heading: "Scores" },
  ].flatMap(({ kind, heading }) =>
    groupFiles(files.filter((file) => file.kind === kind)).map(
      ({ name, files }, index, groups) => ({
        id: `${kind}-${index}`,
        heading: name ? `${heading}: ${name}` : heading,
        kind,
        groupName: name,
        canMoveUp: index > 0,
        canMoveDown: index < groups.length - 1,
        files,
      }),
    ),
  );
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
  const isDated = file.kind === "recording" && file.groupName;
  const group = isDated ? formatRehearsal(isDated) : file.groupName;
  return [describeFile(file), group].filter(Boolean).join(", ");
}

/** The earliest date a recording can have, also set on its date box. */
export const earliestDate = "1900-01-01";

/** Whether this is a real day, written in full: "2026-04-28". */
export function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  // A year typed as "26" can arrive as "0026".
  if (text < earliestDate) return false;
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
