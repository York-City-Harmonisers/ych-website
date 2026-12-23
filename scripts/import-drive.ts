// Copies the choir's Google Drive folder, once downloaded, into the library.
//
//   node scripts/import-drive.ts list <folder>
//     Writes import/files.tsv, to correct in a spreadsheet. Its order is the
//     order the files will be shown in.
//   node scripts/import-drive.ts upload <folder> [--remote] [--profile <name>]
//     Uploads what the list says, to local storage unless "--remote" is given.
//     Safe to run again: it carries on from where it stopped.
//
// "import/" holds the choir's real file names, so it is never committed.
import { execFile } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative, sep } from "node:path";
import { setTimeout } from "node:timers/promises";
import { parseArgs, promisify } from "node:util";
import {
  buildImportList,
  formatImportList,
  importSql,
  readImportList,
} from "../src/lib/members/drive-import.ts";
import {
  describeUploadProblem,
  findFileProblem,
} from "../src/lib/members/files.ts";

const listFile = "import/files.tsv";
const { positionals, values: options } = parseArgs({
  allowPositionals: true,
  options: {
    remote: { type: "boolean", default: false },
    profile: { type: "string" },
    "persist-to": { type: "string" },
  },
});
const [command, folder] = positionals;

function stop(...lines: string[]): never {
  for (const line of lines) console.error(line);
  process.exit(1);
}

function list() {
  // The list may hold someone's corrections.
  if (existsSync(listFile))
    stop(`${listFile} is already there. Move it away to make a new one.`);
  const paths = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .map((path) => path.split(sep).join("/"));
  const { rows, skipped } = buildImportList(paths);
  mkdirSync("import", { recursive: true });
  writeFileSync(listFile, formatImportList(rows), { flag: "wx" });

  const songs = new Set(rows.map(({ song }) => song).filter(Boolean));
  console.log(`${rows.length} files for ${songs.size} songs in ${listFile}:`);
  for (const kind of ["track", "score", "recording", "document"]) {
    const count = rows.filter((row) => row.kind === kind).length;
    console.log(`  ${kind}: ${count}`);
  }
  console.log(`${skipped.length} skipped:`);
  for (const path of skipped) console.log(`  ${path}`);
}

const run = promisify(execFile);
const target = [
  options.remote ? "--remote" : "--local",
  ...(options.profile ? ["--profile", options.profile] : []),
  ...(options["persist-to"] ? ["--persist-to", options["persist-to"]] : []),
];
// Someone signed in to several accounts could otherwise reach the wrong one.
const [, accountId] =
  /"CF_ACCOUNT_ID":\s*"(\w+)"/.exec(readFileSync("wrangler.jsonc", "utf8")) ??
  stop("wrangler.jsonc has no CF_ACCOUNT_ID.");
const env = { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId };
async function wrangler(...args: string[]): Promise<string> {
  const program = "node_modules/wrangler/bin/wrangler.js";
  const { stdout } = await run(
    process.execPath,
    [program, ...args, ...target],
    {
      maxBuffer: 50_000_000,
      env,
    },
  );
  return stdout;
}

async function upload() {
  if (!existsSync(listFile)) stop(`Make ${listFile} first, with "list".`);
  const { problems, ...wanted } = readImportList(
    readFileSync(listFile, "utf8"),
  );
  const sizes = new Map<string, number>();
  for (const { id, path, fileName } of wanted.files) {
    const size = statSync(join(folder, path), { throwIfNoEntry: false })?.size;
    if (size === undefined) {
      problems.push(`${path}: not in the folder`);
      continue;
    }
    sizes.set(id, size);
    const problem = findFileProblem(fileName, size);
    if (problem)
      problems.push(`${path}: ${describeUploadProblem(problem, fileName)}`);
  }
  if (wanted.files.length === 0) problems.push(`${listFile} has no files.`);
  if (problems.length > 0) stop("Nothing was uploaded.", ...problems);

  // A song added by hand would end up in the library twice.
  const answer = await wrangler(
    ...["d1", "execute", "ych-members", "--json"],
    ...["--command", "SELECT id, title FROM songs"],
  );
  const existing: { id: string; title: string }[] =
    JSON.parse(answer)[0].results;
  const byHand = existing.filter(({ id, title }) =>
    wanted.songs.some(
      (song) =>
        song.id !== id && song.title.toLowerCase() === title.toLowerCase(),
    ),
  );
  if (byHand.length > 0)
    stop(
      "Nothing was uploaded. These songs are already in the library:",
      ...byHand.map(({ title }) => `  ${title}`),
    );

  // Only kept for the real library, as local storage is often cleared.
  const doneFile = "import/uploaded.txt";
  const done = new Set(
    options.remote && existsSync(doneFile)
      ? readFileSync(doneFile, "utf8").split("\n")
      : [],
  );
  const waiting = wanted.files.filter(({ id }) => !done.has(id));
  let count = wanted.files.length - waiting.length;
  const failed: string[] = [];
  async function send(file: (typeof waiting)[number], triesLeft = 3) {
    try {
      await wrangler(
        ...["r2", "object", "put", `ych-members-files/${file.r2Key}`],
        ...["--file", join(folder, file.path)],
        ...["--content-type", file.contentType],
      );
      if (options.remote) appendFileSync(doneFile, `${file.id}\n`);
      console.log(`${++count} of ${wanted.files.length}: ${file.path}`);
    } catch (error) {
      // Connections drop, and local storage can be busy.
      if (triesLeft > 1) {
        await setTimeout(1000);
        return send(file, triesLeft - 1);
      }
      failed.push(`${file.path}: ${(error as Error).message}`);
    }
  }
  async function work() {
    for (let file = waiting.shift(); file; file = waiting.shift())
      await send(file);
  }
  await Promise.all([work(), work(), work(), work()]);
  // The rows go last, so the library never lists a file that isn't there.
  if (failed.length > 0)
    stop(
      ...failed,
      `Didn't upload: ${failed.length}. Nothing was added to the library. Run this again.`,
    );

  const sqlFile = "import/rows.sql";
  writeFileSync(sqlFile, importSql(wanted, sizes).join("\n"));
  await wrangler("d1", "execute", "ych-members", "--yes", "--file", sqlFile);
  console.log(
    `Done. The library has all ${wanted.files.length} files, for ${wanted.songs.length} songs.`,
  );
}

if (!folder || (command !== "list" && command !== "upload"))
  stop("Use: node scripts/import-drive.ts list|upload <folder> [--remote]");
if (!existsSync(join(folder, "Repertoire")))
  stop(`${folder} has no "Repertoire" folder in it.`);
if (command === "list") list();
else await upload();
