// Which files the members' area takes, and how it sends them.

// The browser may open these. HTML and SVG must never be added: they can hold
// scripts, which would run as part of our website.
const inlineTypes: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const officeXml = "application/vnd.openxmlformats-officedocument";
const downloadTypes: Record<string, string> = {
  doc: "application/msword",
  docx: `${officeXml}.wordprocessingml.document`,
  xls: "application/vnd.ms-excel",
  xlsx: `${officeXml}.spreadsheetml.sheet`,
  ppt: "application/vnd.ms-powerpoint",
  pptx: `${officeXml}.presentationml.presentation`,
  txt: "text/plain",
};

/** For a file picker: ".mp3" and so on. */
export const acceptedTypes = [inlineTypes, downloadTypes]
  .flatMap(Object.keys)
  .map((extension) => `.${extension}`);

export interface FileType {
  contentType: string;
  /** Whether it may open in the browser, rather than only be downloaded. */
  inline: boolean;
}

/** The type of a file from its name, or null if we don't take that type. */
export function fileTypeFor(fileName: string): FileType | null {
  const extension = /\.([a-z0-9]+)$/i.exec(fileName)?.[1].toLowerCase() ?? "";
  if (Object.hasOwn(inlineTypes, extension))
    return { contentType: inlineTypes[extension], inline: true };
  if (Object.hasOwn(downloadTypes, extension))
    return { contentType: downloadTypes[extension], inline: false };
  return null;
}

// Cloudflare refuses requests over 100 MB.
const maxBytes = 95_000_000;

/** Why an upload wasn't saved. */
const uploadProblems = {
  type: "This file type isn't supported.",
  size: "This file is over 95 MB.",
  empty: "This file is empty.",
  song: "This song isn't in the library any more.",
  details: "Check this file's details, then try again.",
  failed: "This didn't upload. Try again.",
};
export type UploadProblem = keyof typeof uploadProblems;

/** What to tell the admin about it. */
export function describeUploadProblem(
  problem: UploadProblem,
  fileName: string,
): string {
  const canBeMp3 = problem === "size" && isAudio(fileName);
  return `${uploadProblems[problem]}${canBeMp3 ? " Try exporting it as an MP3." : ""}`;
}

export function isAudio(fileName: string): boolean {
  return Boolean(fileTypeFor(fileName)?.contentType.startsWith("audio/"));
}

/** What can be told from a file's name and size, before sending it. */
export function findFileProblem(
  fileName: string,
  sizeBytes: number,
): "type" | "size" | "empty" | null {
  if (!fileTypeFor(fileName)) return "type";
  if (sizeBytes > maxBytes) return "size";
  return sizeBytes === 0 ? "empty" : null;
}

/**
 * Reads the answer to an upload. Anything unexpected is a failure: once the
 * session has ended, the answer is a page to sign in on, not one of ours.
 */
export function readUploadAnswer(
  status: number,
  text: string,
): "saved" | UploadProblem {
  try {
    const answer = JSON.parse(text);
    if (status === 201 && answer.ok === true && answer.id) return "saved";
    if (answer.ok === false && Object.hasOwn(uploadProblems, answer.reason))
      return answer.reason;
  } catch {
    // not JSON, or not an object
  }
  return "failed";
}

/** How to send a stored type: one we don't take is only ever a download. */
export function servedType(contentType: string): FileType {
  if (Object.values(inlineTypes).includes(contentType))
    return { contentType, inline: true };
  if (Object.values(downloadTypes).includes(contentType))
    return { contentType, inline: false };
  return { contentType: "application/octet-stream", inline: false };
}

/**
 * The part of a file a Range header asks for. Null means send all of it, which
 * is also the answer to a header that asks for several parts or makes no sense.
 */
export function parseRange(
  header: string | null,
  size: number,
): { offset: number; length: number } | "unsatisfiable" | null {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/i.exec(header ?? "") ?? [];
  if (!first && !last) return null;
  if (first && last && Number(last) < Number(first)) return null;

  // Without a first byte, the number is how many to send from the end.
  const offset = first ? Number(first) : Math.max(size - Number(last), 0);
  const end = first && last ? Math.min(Number(last) + 1, size) : size;
  return offset < end ? { offset, length: end - offset } : "unsatisfiable";
}

export function contentDisposition(fileName: string, inline: boolean): string {
  // For old browsers, which don't read the full name after it.
  const plainName = fileName.replace(/[^\x20-\x7e]|["\\%]/gu, "_");
  const fullName = encodeURIComponent(fileName.toWellFormed()).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  const disposition = inline ? "inline" : "attachment";
  return `${disposition}; filename="${plainName}"; filename*=UTF-8''${fullName}`;
}

/** The part of Cloudflare's R2 that is used here, so tests can stand in for it. */
export interface Bucket {
  head(
    key: string,
  ): Promise<{ size: number; etag: string; httpEtag: string } | null>;
  /** Without a body if the object no longer matches `onlyIf`. */
  get(
    key: string,
    options: {
      onlyIf: { etagMatches: string };
      range?: { offset: number; length: number };
    },
  ): Promise<{ body?: ReadableStream } | null>;
}

/** Answers a GET or HEAD request for a file, given its database row. */
export async function serveFile(
  request: Request,
  file: { r2Key: string; fileName: string; contentType: string } | null,
  bucket: Bucket,
): Promise<Response> {
  const object = file && (await bucket.head(file.r2Key));
  if (!object) return notFound();

  const type = servedType(file.contentType);
  const download = new URL(request.url).searchParams.has("download");
  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "Content-Disposition": contentDisposition(
      file.fileName,
      type.inline && !download,
    ),
    "Content-Type": type.contentType,
    ETag: object.httpEtag,
    "X-Content-Type-Options": "nosniff",
  });

  if (hasSameVersion(request.headers.get("If-None-Match"), object.httpEtag))
    return new Response(null, { status: 304, headers });

  // The object's real size, as a wrong one would break playing and skipping.
  headers.set("Content-Length", String(object.size));
  // Ranges only apply to GET.
  if (request.method === "HEAD") return new Response(null, { headers });

  // A browser may already have part of an older version: it needs all of this one.
  const ifRange = request.headers.get("If-Range");
  const range =
    ifRange === null || ifRange === object.httpEtag
      ? parseRange(request.headers.get("Range"), object.size)
      : null;
  if (range === "unsatisfiable") {
    return new Response("There's nothing in that part of the file.", {
      status: 416,
      headers: {
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes */${object.size}`,
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const found = await bucket.get(file.r2Key, {
    onlyIf: { etagMatches: object.etag },
    range: range ?? undefined,
  });
  if (!found?.body) return notFound();
  if (!range) return new Response(found.body, { headers });

  const { offset, length } = range;
  headers.set("Content-Length", String(length));
  headers.set(
    "Content-Range",
    `bytes ${offset}-${offset + length - 1}/${object.size}`,
  );
  return new Response(found.body, { status: 206, headers });
}

function hasSameVersion(ifNoneMatch: string | null, etag: string): boolean {
  return (ifNoneMatch ?? "")
    .split(",")
    .map((value) => value.trim().replace(/^W\//, ""))
    .some((value) => value === "*" || value === etag);
}

function notFound(): Response {
  return new Response("We can't find this file.", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
