// For scripts/import-drive.ts, which copies the choir's Google Drive folder into
// the library: works out what each file is from where it was, and turns the
// corrected list into rows for the database.
import { createHash } from "node:crypto";
import { fileTypeFor, isAudio } from "./files.ts";
import {
  isDate,
  isSongKind,
  maxLengths,
  tidyDetails,
  type LibraryFile,
} from "./library.ts";

export interface DriveFile {
  kind: "track" | "score" | "recording" | "document";
  song: string | null;
  isCurrent: boolean;
  part: string | null;
  label: string | null;
  group: string | null;
}

/** A line of the list that is corrected in a spreadsheet, as text. */
export interface ImportRow {
  song: string;
  current: string;
  kind: string;
  group: string;
  part: string;
  label: string;
  path: string;
  id: string;
}

export interface ImportSong {
  id: string;
  title: string;
  isCurrent: boolean;
}

export interface ImportList {
  songs: ImportSong[];
  files: (Omit<LibraryFile, "sizeBytes"> & { path: string })[];
}

const columns = [
  "song",
  "current",
  "kind",
  "group",
  "part",
  "label",
  "path",
  "id",
] as const satisfies (keyof ImportRow)[];

// In the order they are listed on a song's page.
const parts: Record<string, string[]> = {
  "Full mix": ["full", "mix", "all"],
  Solo: ["solo"],
  Soprano: ["soprano", "sop"],
  Alto: ["alto"],
  Tenor: ["tenor"],
  Lead: ["lead"],
  Baritone: ["baritone", "bari"],
  Bass: ["bass"],
};
const labels: Record<string, string[]> = {
  predominant: ["predominant", "predom"],
  left: ["left"],
  missing: ["missing", "no"],
};
// Folders that hold songs' folders, rather than being a song's.
const songShelves = ["ARCHIVED", "Christmas Repertoire"];

const inOrder = new Intl.Collator("en-GB", { numeric: true }).compare;

/**
 * What a file is, from its path in the "York City Harmonisers" folder, or null
 * if it isn't for the library.
 */
export function describeDriveFile(path: string): DriveFile | null {
  const folders = path.normalize("NFC").split("/");
  const fileName = folders.pop()!;
  const top = folders.shift();
  const isPdf = /\.pdf$/i.test(fileName);
  const name = fileName.replace(/\.[^.]*$/, "");
  const file = {
    song: null,
    isCurrent: true,
    part: null,
    label: null,
    group: null,
  };
  if (!fileTypeFor(fileName)) return null;

  if (top === "Recordings" && folders.length > 0 && isAudio(fileName)) {
    return {
      ...file,
      kind: "recording",
      // The number in front is only there to keep them in order.
      label: name.replace(/^\d+[\s.-]+/, ""),
      group: findDate(folders.join(" ")),
    };
  }
  if (top === "Resources" && isPdf) {
    return { ...file, kind: "document", label: name };
  }
  if (top !== "Repertoire" || !(isAudio(fileName) || isPdf)) return null;

  const isCurrent = folders[0] !== "ARCHIVED";
  while (songShelves.includes(folders[0])) folders.shift();
  if (folders.length === 0) return null;
  const [song, ...groups] = folders.map(restoreApostrophes);
  const inSong = {
    ...file,
    song,
    isCurrent,
    group: groups.join(" - ") || null,
  };
  if (isPdf) return { ...inSong, kind: "score" };
  return { ...inSong, kind: "track", ...describeTrack(name, song) };
}

function describeTrack(name: string, song: string) {
  // Without the title, so that its words can't be mistaken for parts.
  const rest = withoutTitle(name, song)
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
    .replaceAll("_", " ")
    .replace(/^[\s-]+|[\s-]+$/g, "");
  const initials = wordsOf(song).map((word) => word[0]);
  const words = wordsOf(rest).filter((word) => word !== initials.join(""));
  if (words.length === 0) return { part: "Full mix", label: null };

  const found = Object.keys(parts).filter((part) =>
    parts[part].some((word) => words.includes(word)),
  );
  const voices = found.filter((part) => part !== "Full mix");
  // Two parts, or none, is for a person to sort out.
  const [part] = voices.length > 0 ? voices : found;
  if (!part || voices.length > 1) return { part: null, label: rest };

  const next = words[words.findIndex((word) => parts[part].includes(word)) + 1];
  const label = Object.keys(labels).find((label) =>
    labels[label].some((word) => words.includes(word)),
  );
  return {
    part: /^\d$/.test(next ?? "") ? `${part} ${next}` : part,
    label: label ?? null,
  };
}

/** The title is found whatever is between its letters, as in "NEW-YORK". */
function withoutTitle(name: string, title: string): string {
  const letters = title.match(/[\p{L}\p{N}]/gu) ?? [];
  if (letters.length === 0) return name;
  return name.replace(new RegExp(letters.join("[^\\p{L}\\p{N}]*"), "iu"), " ");
}

function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Drive writes "Can't" as "Can_t" when it is downloaded. */
function restoreApostrophes(name: string): string {
  return name.replace(/(\p{L})_(t|s|re|ll|ve|d|m)(?![\p{L}\p{N}])/giu, "$1'$2");
}

/** "Rehearsal 28-04-26" as "2026-04-28". */
function findDate(text: string): string | null {
  const [, day, month, year] =
    /(?<!\d)(\d\d)-(\d\d)-(\d\d)(?!\d)/.exec(text) ?? [];
  const date = `20${year}-${month}-${day}`;
  return isDate(date) ? date : null;
}

/** The same ID every time for the same text, so nothing is added twice. */
function stableId(text: string): string {
  const hash = createHash("sha256").update(text).digest("hex");
  const variant = "89ab"[parseInt(hash[16], 16) % 4];
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `8${hash.slice(13, 16)}`,
    `${variant}${hash.slice(17, 20)}`,
    hash.slice(20, 32),
  ].join("-");
}

/** The list to correct, in the order the files will be shown. */
export function buildImportList(paths: string[]): {
  rows: ImportRow[];
  skipped: string[];
} {
  const found = paths.map((path) => ({ path, file: describeDriveFile(path) }));
  const kinds = ["track", "score", "recording", "document"];
  const placeOf = (names: Record<string, string[]>, name: string | null) => {
    const place = Object.keys(names).findIndex((each) =>
      name?.startsWith(each),
    );
    return place === -1 ? Infinity : place;
  };
  const compare = (a: number, b: number) => (a === b ? 0 : a - b);
  const rows = found
    .flatMap(({ path, file }) => (file ? [{ path, file }] : []))
    .sort(
      (a, b) =>
        Number(!a.file.song) - Number(!b.file.song) ||
        inOrder(a.file.song ?? "", b.file.song ?? "") ||
        kinds.indexOf(a.file.kind) - kinds.indexOf(b.file.kind) ||
        inOrder(a.file.group ?? "", b.file.group ?? "") ||
        compare(placeOf(parts, a.file.part), placeOf(parts, b.file.part)) ||
        inOrder(a.file.part ?? "", b.file.part ?? "") ||
        compare(placeOf(labels, a.file.label), placeOf(labels, b.file.label)) ||
        inOrder(a.path, b.path),
    )
    .map(({ path, file }) => ({
      song: file.song ?? "",
      current: file.isCurrent ? "yes" : "no",
      kind: file.kind,
      group: file.group ?? "",
      part: file.part ?? "",
      label: file.label ?? "",
      path,
      id: stableId(path.normalize("NFC")),
    }));
  const skipped = found
    .filter(({ file }) => !file)
    .map(({ path }) => path)
    .sort(inOrder);
  return { rows, skipped };
}

export function formatImportList(rows: ImportRow[]): string {
  const cell = (text: string) =>
    /["\t\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  return [[...columns], ...rows.map((row) => columns.map((name) => row[name]))]
    .map((cells) => `${cells.map(cell).join("\t")}\n`)
    .join("");
}

/** Tab-separated cells, some in quotes, as spreadsheets save them. */
function readCells(text: string): string[][] {
  const lines: string[][] = [[]];
  const cells = /(?:"((?:[^"]|"")*)"|([^\t\r\n]*))(\t|\r\n|\r|\n|$)/gy;
  for (const [all, quoted, plain, end] of text.matchAll(cells)) {
    if (!all) break;
    lines.at(-1)!.push(quoted?.replaceAll('""', '"') ?? plain);
    if (end && end !== "\t") lines.push([]);
  }
  return lines;
}

/** The corrected list. Its order is the order the files will be shown in. */
export function readImportList(
  text: string,
): ImportList & { problems: string[] } {
  const [heading, ...lines] = readCells(text.replace(/^\ufeff/, ""));
  const songs = new Map<string, ImportSong>();
  const files: ImportList["files"] = [];
  const problems: string[] = [];
  const missing = columns.filter((name) => !heading.includes(name));
  if (missing.length > 0) {
    problems.push(`The first line has no column called: ${missing.join(", ")}`);
    return { songs: [], files, problems };
  }

  const ids = new Set<string>();
  const places = new Map<string, number>();
  for (const [index, cells] of lines.entries()) {
    if (cells.every((cell) => !cell.trim())) continue;
    const row = Object.fromEntries(
      columns.map((name) => [
        name,
        (cells[heading.indexOf(name)] ?? "").trim(),
      ]),
    ) as Record<keyof ImportRow, string>;
    const kind = row.kind.toLowerCase();
    const current = row.current.toLowerCase();
    const fileName = row.path.split("/").at(-1)!;
    const type = fileTypeFor(fileName);
    const details = tidyDetails({
      kind,
      part: row.part,
      label: row.label,
      groupName: row.group,
    });
    const title = row.song.replace(/\s+/g, " ");
    const song = {
      id: stableId(`song: ${title.normalize("NFC")}`),
      title,
      isCurrent: current === "yes",
    };

    const problem = () => {
      if (!["track", "score", "recording", "document"].includes(kind))
        return "the kind must be track, score, recording or document";
      if (current !== "yes" && current !== "no")
        return "current must be yes or no";
      if (kind === "recording" && !isDate(row.group))
        return "a recording's group must be its date, written like 2026-04-28";
      if (!details)
        return `the part, label and group can have ${maxLengths.detail} characters each`;
      if (isSongKind(kind) !== Boolean(title))
        return isSongKind(kind)
          ? "the song is missing"
          : `a ${kind} can't belong to a song`;
      if (title.length > maxLengths.title)
        return `the song's title is over ${maxLengths.title} characters`;
      if (!type) return "the site doesn't take this type of file";
      if (row.path.split("/").some((folder) => folder === ".." || !folder))
        return "the path isn't inside the folder";
      if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(row.id))
        return "the ID has been changed";
      if (ids.has(row.id)) return "this file is in the list twice";
      if (
        songs.has(song.id) &&
        songs.get(song.id)!.isCurrent !== song.isCurrent
      )
        return `${title} is both current and not current`;
      return null;
    };
    const found = problem();
    if (found || !details || !type) {
      problems.push(`Line ${index + 2}: ${found}`);
      continue;
    }

    ids.add(row.id);
    const isInSong = isSongKind(kind);
    if (isInSong) songs.set(song.id, song);
    const list = isInSong ? song.id : kind;
    const position = (places.get(list) ?? 0) + 1;
    places.set(list, position);
    files.push({
      ...details,
      kind: kind as LibraryFile["kind"],
      id: row.id,
      songId: isInSong ? song.id : null,
      position,
      r2Key: `drive/${row.id}`,
      fileName: fileName.normalize("NFC"),
      contentType: type.contentType,
      path: row.path,
    });
  }
  return { songs: [...songs.values()], files, problems };
}

/**
 * One statement for each song and file. What is already there stays as it is,
 * so it is safe to run again.
 */
export function importSql(
  { songs, files }: ImportList,
  sizes: Map<string, number>,
): string[] {
  const literal = (value: string | number | null) =>
    typeof value === "string"
      ? `'${value.replaceAll("'", "''")}'`
      : String(value ?? "NULL");
  const insert = (table: string, row: Record<string, string | number | null>) =>
    `INSERT INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.values(
      row,
    )
      .map(literal)
      .join(", ")}) ON CONFLICT (id) DO NOTHING;`;
  return [
    ...songs.map(({ id, title, isCurrent }) =>
      insert("songs", { id, title, is_current: isCurrent ? 1 : 0 }),
    ),
    ...files.map((file) =>
      insert("files", {
        id: file.id,
        song_id: file.songId,
        kind: file.kind,
        part: file.part,
        position: file.position,
        label: file.label,
        group_name: file.groupName,
        r2_key: file.r2Key,
        file_name: file.fileName,
        content_type: file.contentType,
        size_bytes: sizes.get(file.id)!,
      }),
    ),
  ];
}
