# Members' Area Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A private `/members` area where current members find songs, tracks, recordings and documents, and admins manage people and files.

**Architecture:** Public pages stay static. Pages under `/members` render on demand in the existing Worker. Cloudflare Access checks the person's email, then Astro middleware checks the token and the member list in D1 on every request. Files sit in a private R2 bucket and are served only through a gated route.

**Tech Stack:** Astro 7.4, `@astrojs/cloudflare` 14.4, D1, R2, Cloudflare Access, `jose`, Node 22 test runner, plain CSS.

**Spec:** `docs/superpowers/specs/2026-12-23-members-area-design.md`

**Do first:** `docs/superpowers/plans/2026-12-23-cloudflare-account-move.md`. Tasks 2 to 4 can be written meanwhile, but Task 1 needs the choir's account.

## Global Constraints

- The repository is **public**. Never commit members' details, real file lists, secrets or anything downloaded from Drive.
- Agents never run `wrangler` commands that touch Cloudflare (`--remote`, `deploy`, `secret put`). Steps marked **Peter** are his. `--local` commands are fine.
- `jose` is the only new dependency.
- Approved config changes: `wrangler.jsonc` as in Task 4. Change `astro.config.mjs` only if something can't work without it.
- Keep `session: false` and `output: "static"` in `astro.config.mjs`.
- Pure logic goes in `src/lib/` with tests beside it, using `node:test`, `.ts` import extensions, and no `astro:*` or `cloudflare:*` imports. Database functions take the database as an argument.
- Emails are trimmed and lower-cased before being stored or compared. Never log emails or tokens.
- Uploads: 95 MB maximum (`95 * 1000 * 1000` bytes).
- Follow the copy, design and accessibility rules in `AGENTS.md`: British English, sentence case, no exclamation marks, kit classes and tokens only.
- Before each commit: `npm run format`, `npm run check`, `npm test`, `npm run build`. Prefix with `command` if the shell can't find Node.

## Already proved

Tested on 23 December 2026 in a throwaway local copy with the installed versions:

- `prerender = false` pages read D1 and R2 through `import { env } from "cloudflare:workers"`, in both `astro dev` and `wrangler dev`.
- With `run_worker_first: ["/members", "/members/*"]`, browser navigation to `/members` reaches the Worker, and public pages and the 404 page still work.
- `context.isPrerendered` separates static pages from gated ones in middleware.
- R2 returns correct partial content for `Range` requests.
- Astro's origin check blocks cross-site form posts but **not** a cross-site `PUT` with a binary body, so Task 4 adds its own check.
- `node:sqlite` can test database code without a new dependency. This was run on Node 26 only: `npx node@22` silently used the installed Node 26. Node 22 has had it without a flag since 22.13, so it should work there, but the first real Node 22 run will be CI on pull request 1.

Still to prove on the live account (Task 5): Access path cover, one-time codes, group updates, and processing time.

## Review Focus

- A file name with accents, quotes or an emoji should upload and download under its own name (Task 7).
- A sign-in email typed with capitals or spaces should match the member list (Tasks 2 and 3).
- A phone asking for the end of a file (`bytes=-500`) or past the end should get a correct 206 or 416, not an error (Task 7).
- Two admins demoting each other at the same moment must still leave one admin (Task 3).
- An upload that fails halfway should leave no broken entry in the song, and the rest of the batch should continue (Task 8).

## Files

| File                               | Responsibility                                                |
| ---------------------------------- | ------------------------------------------------------------- |
| `migrations/0001_members_area.sql` | Database tables                                               |
| `src/lib/members/identity.ts`      | Token checking, email clean-up, access decision, origin check |
| `src/lib/members/people.ts`        | Member queries and admin rules                                |
| `src/lib/members/access-group.ts`  | Sending the member list to Cloudflare                         |
| `src/lib/members/library.ts`       | Song and file queries, grouping, ordering                     |
| `src/lib/members/files.ts`         | File types, `Range`, download headers                         |
| `src/lib/members/drive-import.ts`  | Working out song, part, label and group from Drive paths      |
| `src/lib/members/test-db.ts`       | Test helper: a D1-shaped wrapper around `node:sqlite`         |
| `src/middleware.ts`                | Applies the gate to every on-demand route                     |
| `src/layouts/MembersLayout.astro`  | Shell for members' pages                                      |
| `src/pages/members/**`             | Pages and endpoints                                           |
| `scripts/import-drive.ts`          | One-off import                                                |
| `docs/members-area.md`             | Guide for admins, plus setup and recovery                     |

## Pull requests

1. Tasks 2 to 5: the gate and a placeholder page. Not linked from the site.
2. Task 6: people.
3. Tasks 7 and 8: library and uploads.
4. Tasks 9 and 10: import and launch.

---

### Task 1: Cloudflare setup (Peter)

No code. Record the values marked → for later tasks; they are identifiers, not secrets, except the API token.

- [x] **Step 1:** Create the D1 database `ych-members` → database ID.
- [x] **Step 2:** Create the R2 bucket `ych-members-files`. Leave public access and the `r2.dev` address off.
- [x] **Step 3:** Turn on Zero Trust, Free plan. Choose a team name → `https://<team>.cloudflareaccess.com`.
- [x] **Step 4:** Add One-time PIN under Integrations > Identity providers. New accounts don't have it by default.
- [x] **Step 5:** Create an Access group named `Members` containing only your own email → group ID.
- [x] **Step 6:** Create a self-hosted application with two destinations, `yorkcityharmonisers.com/members` and `yorkcityharmonisers.com/members/*`. Allow only the `Members` group, with One-time PIN as the only login method and a session of one month → application audience (AUD) tag.
- [x] **Step 7:** Set seat expiry to one month (Zero Trust > Settings > Admin controls).
- [x] **Step 8:** Create an API token with only "Access: Organizations, Identity Providers, and Groups Write" on this account. Keep it for Task 6.
- [x] **Step 9:** Give the Workers Builds token D1 edit permission, which the default one lacks. Leave the deploy command alone until Task 5.
- [x] **Step 10:** Confirm that preview builds are off (Settings > Build > Branch control), and that the build command is `npm run build`, as that runs the safety checks. Confirm too that the build uses the Node version in `.nvmrc` (shown at the top of a build log). It needs 22.18 or later to run the checks; if it's older, set `NODE_VERSION` in the build variables.

---

### Task 2: Identity logic

**Files:**

- Create: `src/lib/members/identity.ts`
- Test: `src/lib/members/identity.test.ts`
- Modify: `package.json` (add `jose`)

**Interfaces:**

- Produces:
  - `normaliseEmail(raw: string): string`
  - `verifyAccessToken(token: string | null, options: { issuer: string; audience: string; keys: JWTVerifyGetKey }): Promise<string | null>` returns the normalised email, or `null` for any failure
  - `interface Member { email: string; name: string; isAdmin: boolean }`
  - `decideAccess(input: { email: string | null; member: Member | null; routePattern: string }): "allow" | "not-signed-in" | "not-a-member" | "not-an-admin"`
  - `isSameOrigin(method: string, origin: string | null, siteOrigin: string): boolean`

- [ ] **Step 1: Write the failing tests.** Sign tokens with a key pair from `jose`'s `generateKeyPair("RS256")` and pass `createLocalJWKSet` as `keys`.

```ts
assert.equal(normaliseEmail("  Sam@Example.COM "), "sam@example.com");

// verifyAccessToken: one test each
// valid token with email "Sam@Example.com" → "sam@example.com"
// null token, "not-a-token", wrong issuer, wrong audience, expired,
// signed by a different key, no email claim → null

const member = { email: "a@example.com", name: "A", isAdmin: false };
const admin = { ...member, isAdmin: true };
const decide = (email, m, routePattern) =>
  decideAccess({ email, member: m, routePattern });
assert.equal(decide(null, null, "/members"), "not-signed-in");
assert.equal(decide("a@example.com", null, "/members"), "not-a-member");
assert.equal(decide("a@example.com", member, "/members"), "allow");
assert.equal(
  decide("a@example.com", member, "/members/admin/people"),
  "not-an-admin",
);
assert.equal(decide("a@example.com", admin, "/members/admin/people"), "allow");

const site = "https://yorkcityharmonisers.com";
assert.equal(isSameOrigin("GET", null, site), true);
assert.equal(isSameOrigin("PUT", site, site), true);
assert.equal(isSameOrigin("PUT", "https://evil.test", site), false);
assert.equal(isSameOrigin("PUT", null, site), false);
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Use `jwtVerify` with `algorithms: ["RS256"]`. `isSameOrigin` lets only `GET` and `HEAD` through without a matching origin.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `Add members' area identity checks`.

---

### Task 3: Database and people

**Files:**

- Create: `migrations/0001_members_area.sql`, `src/lib/members/people.ts`, `src/lib/members/test-db.ts`
- Test: `src/lib/members/people.test.ts`

**Interfaces:**

- Consumes: `Member`, `normaliseEmail` from Task 2.
- Produces:
  - `interface Db { prepare(sql: string): DbStatement }`, where `DbStatement` has `bind`, `first`, `all` and `run`, typed as the subset of D1 used here. The real `D1Database` must be assignable to it.
  - `createTestDb(): Db`, which applies every file in `migrations/` to an in-memory database
  - `findMember(db, email): Promise<Member | null>`
  - `listMembers(db): Promise<Member[]>`, by name
  - `addMember(db, { email, name }): Promise<"added" | "exists" | "invalid">`
  - `removeMember(db, email): Promise<"done" | "last-admin" | "not-found">`
  - `setAdmin(db, email, isAdmin): Promise<"done" | "last-admin" | "not-found">`

- [ ] **Step 1: Write the migration.**

```sql
CREATE TABLE members (
  email TEXT PRIMARY KEY CHECK (email = lower(trim(email))),
  name TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE songs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  credit TEXT,
  notes TEXT,
  is_current INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE files (
  id TEXT PRIMARY KEY,
  song_id TEXT REFERENCES songs (id),
  kind TEXT NOT NULL CHECK (kind IN ('track', 'score', 'recording', 'document')),
  part TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  label TEXT,
  group_name TEXT,
  r2_key TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((kind IN ('track', 'score')) = (song_id IS NOT NULL))
);
CREATE INDEX files_by_song ON files (song_id, position);
```

`file_name` isn't in the spec's table. It is needed so downloads keep their name.

- [ ] **Step 2: Write the failing tests.** Names and assertions:
  - `addMember` stores `" Sam@Example.COM "` as `sam@example.com`, and `findMember(db, "SAM@example.com")` finds it
  - adding the same email with different capitals → `"exists"`
  - `addMember` with `"nope"` or a blank name → `"invalid"`
  - removing or demoting the only admin → `"last-admin"`, and they are still an admin afterwards
  - with two admins, demoting both in a `Promise.all` leaves exactly one
  - removing a member, then `findMember` → `null`
- [ ] **Step 3: Run** `npm test`. Expected: FAIL.
- [ ] **Step 4: Implement.** Enforce the last-admin rule inside the single `UPDATE` or `DELETE` statement (`AND (is_admin = 0 OR (SELECT count(*) FROM members WHERE is_admin = 1) > 1)`), then use the changed-row count. Checking first in a separate query would allow both demotions.
- [ ] **Step 5: Run** `npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `Add members' area database and people logic`.

---

### Task 4: The gate

**Files:**

- Modify: `wrangler.jsonc`, `.gitignore`
- Create: `src/middleware.ts`, `src/env.d.ts`, `src/layouts/MembersLayout.astro`, `src/pages/members/index.astro`, `src/pages/members/no-access.astro`, `.dev.vars.example`, `scripts/seed-local.sql`

**Interfaces:**

- Consumes: Tasks 2 and 3.
- Produces: `Astro.locals.member: Member` on every allowed request. `MembersLayout` props: `{ title: string }`.

- [ ] **Step 1: Configure `wrangler.jsonc`.** Add to the existing settings:

```jsonc
"assets": {
  // …existing keys…
  "run_worker_first": ["/members", "/members/*"]
},
"d1_databases": [{ "binding": "DB", "database_name": "ych-members", "database_id": "<Task 1>", "migrations_dir": "migrations" }],
"r2_buckets": [{ "binding": "FILES", "bucket_name": "ych-members-files" }],
"vars": { "ACCESS_ISSUER": "https://<team>.cloudflareaccess.com", "ACCESS_AUD": "<Task 1>" }
```

If Task 1 isn't done, use an all-zero database ID locally and don't merge.

- [ ] **Step 2: Type the environment** in `src/env.d.ts`: `DB`, `FILES`, `ACCESS_ISSUER`, `ACCESS_AUD`, `DEV_MEMBER_EMAIL?`, and `App.Locals.member`. Task 6 adds its own.
- [ ] **Step 3: Write the middleware.** In order:
  1. If `context.isPrerendered`, call `next()` and stop. **Everything else is gated**, whatever its address, so a new on-demand route can't be left open by accident.
  2. If `isSameOrigin` is false → 403.
  3. Get the email: `verifyAccessToken` on the `Cf-Access-Jwt-Assertion` header, with `createRemoteJWKSet` for `${ACCESS_ISSUER}/cdn-cgi/access/certs` created once per Worker instance. Only inside `if (import.meta.env.DEV)`, use `DEV_MEMBER_EMAIL` instead.
  4. `findMember`, then `decideAccess` with `context.routePattern`.
  5. `not-signed-in` and `not-an-admin` → plain 403. `not-a-member` → `no-access.astro` with status 403.
  6. Any thrown error in steps 2 to 4 → 503, never `next()`.
  7. On every response, set `X-Robots-Tag: noindex`, and `Cache-Control: private, no-store` unless the route has already set `Cache-Control`.
- [ ] **Step 4: Build the pages.** `MembersLayout` has the site's `<head>` and header, no action bar or closing section, and a line with the member's name, "Sign out" (`/cdn-cgi/access/logout`) and, for admins, "Manage people", "Manage songs", "Manage recordings" and "Manage documents". Add only the links whose pages exist. The placeholder index says "Members' area" and "Songs and recordings are on their way." `no-access.astro` must not read `locals.member`; it says "This email address isn't on our members list. If you think it should be, email hello@yorkcityharmonisers.com." with a sign-out link.
- [ ] **Step 5: Set up local development.** `.dev.vars.example` contains `DEV_MEMBER_EMAIL=admin@example.com`, and `scripts/seed-local.sql` adds made-up people: `admin@example.com` (admin) and `member@example.com`. Confirm `.gitignore` already covers `.dev.vars`.
- [ ] **Step 6: Check locally**, after `npx wrangler d1 migrations apply ych-members --local` and running the seed with `--local`:
  - `astro dev` as admin and member → placeholder with the right name; as `stranger@example.com` → the no-access page with status 403
  - `npm run build`, then `wrangler dev`: `curl -i -H 'Sec-Fetch-Mode: navigate' localhost:8787/members` → 403 with no name in the body
  - `grep -r --include='*.js' --include='*.mjs' DEV_MEMBER_EMAIL dist/server` → no matches. `npm run build` now checks this too.
  - `/`, `/about/` and a made-up address behave as before
- [ ] **Step 7: Commit** `Add gated members' area`.

---

### Task 5: Prove it live

This is the spec's "Check first" trial. **Stop and talk to Peter if any check fails.** Don't start Task 6 until all pass.

- [x] **Step 1 (Peter): Set the deploy command** to the following, just before merging. The nightly rebuild runs it too, which is safe because applied migrations are skipped.

```bash
npx wrangler d1 migrations apply ych-members --remote && npx wrangler deploy
```

- [x] **Step 2:** Open pull request 1. Peter reviews and merges.
- [x] **Step 3 (Peter): Add himself as the first admin**, replacing the example values. The email must be in lower case, or the database refuses it:

```bash
npx wrangler d1 execute ych-members --remote --command "INSERT INTO members (email, name, is_admin) VALUES ('you@example.com', 'Your name', 1)"
```

- [x] **Step 4: Check each of these:**

| Check                                                                       | Expected                               |
| --------------------------------------------------------------------------- | -------------------------------------- |
| `/members`, `/members/` and `/members/anything` in a private window         | Cloudflare's sign-in page              |
| Sign in with an emailed code                                                | Placeholder with Peter's name          |
| Sign in with an email not in the group                                      | Says a code was sent, but none arrives |
| Add a second email to the group only, then sign in with it                  | Our no-access page                     |
| "Sign out", then open `/members` again                                      | Session ends; asks for a code again    |
| `/members` on the `workers.dev` address                                     | 403                                    |
| Home page and a made-up address                                             | Unchanged                              |
| CPU time for `/members` in the Worker's metrics, over 20 or more page loads | p99 under 10 ms                        |

- [x] **Step 5:** If CPU time is over 10 ms, ask Peter whether to move to the $5 a month plan. Don't upgrade or redesign without his answer.
- [x] **Step 6:** Record the results under "Check first" in the spec, without email addresses. Commit `Record members' area trial results`.

---

### Task 6: Manage people

**Files:**

- Create: `src/lib/members/access-group.ts`, `src/pages/members/admin/people.astro`
- Test: `src/lib/members/access-group.test.ts`
- Modify: `src/env.d.ts`, `wrangler.jsonc` (vars `CF_ACCOUNT_ID`, `ACCESS_GROUP_ID`)

**Interfaces:**

- Consumes: `listMembers`, `addMember`, `removeMember`, `setAdmin`.
- Produces: `syncAccessGroup(emails: string[], config: { accountId: string; groupId: string; token: string }, fetcher?: typeof fetch): Promise<boolean>`

- [x] **Step 1: Write the failing tests** with a fake `fetcher`:
  - sends `PUT https://api.cloudflare.com/client/v4/accounts/acc/access/groups/grp` with a bearer token and exactly this body:

```ts
{
  name: "Members",
  include: [{ email: { email: "a@example.com" } }, { email: { email: "b@example.com" } }],
}
```

- returns `false`, without throwing, for a 500, for `{ success: false }` and for a network error
- returns `false` and makes no request for an empty list
- [x] **Step 2: Run** `npm test` → FAIL. **Implement**, with a 10-second timeout. **Run** again → PASS.
- [x] **Step 3: Build the page.** Forms post back to the same page with `action` set to `add`, `remove`, `make-admin`, `remove-admin` or `sync`. Write to the database first, then sync the whole list, then redirect (303) with a result code in the query string, never an email address.
  - Removing asks for confirmation with a `<dialog>`: "Remove Sam? They'll lose access straight away."
  - Messages: "Saved." / "Saved, but sign-in hasn't been updated." with a "Try again" button / "This is the only admin. Make someone else an admin first." / "That email address is already on the list."
  - After adding someone, show copyable text: "You can now use the York City Harmonisers members' area: https://yorkcityharmonisers.com/members. Enter this email address and we'll send you a code to sign in."
  - Above 45 members, show "Sign-in is free for up to 50 people."
- [x] **Step 4: Check locally** as admin with no API token set: every action saves and shows the "hasn't been updated" message. As a member, `/members/admin/people` → 403.
- [x] **Step 5 (Peter): Store the API token.**

```bash
npx wrangler secret put CF_ACCESS_TOKEN --name ych-website
```

- [x] **Step 6: Commit** `Add people management`, open pull request 2, and after merging check live that adding a person lets them sign in, and removing them blocks their next click while they are still signed in.

---

### Task 7: Library pages and file serving

**Files:**

- Create: `src/lib/members/library.ts`, `src/lib/members/files.ts`, `src/components/members/TrackList.astro`, `src/pages/members/songs/[id].astro`, `src/pages/members/recordings.astro`, `src/pages/members/documents.astro`, `src/pages/members/files/[id].ts`
- Test: `src/lib/members/library.test.ts`, `src/lib/members/files.test.ts`
- Modify: `src/pages/members/index.astro`, `scripts/seed-local.sql`

**Interfaces:**

- Produces:
  - `interface Song { id; title; credit: string | null; notes: string | null; isCurrent: boolean }`
  - `interface LibraryFile { id; songId: string | null; kind: "track" | "score" | "recording" | "document"; part; label; groupName: string | null; position: number; r2Key; fileName; contentType: string; sizeBytes: number }`
  - `listSongs(db): Promise<Song[]>`, current first, then by title ignoring case
  - `getSong(db, id): Promise<{ song: Song; files: LibraryFile[] } | null>`, files by `position`
  - `listFiles(db, kind: "recording" | "document"): Promise<LibraryFile[]>`, newest first
  - `getFile(db, id): Promise<LibraryFile | null>`
  - `groupFiles(files): { name: string | null; files: LibraryFile[] }[]`, in order of first appearance
  - `matchesSearch(song: Song, query: string): boolean`
  - `fileTypeFor(fileName: string): { contentType: string; inline: boolean } | null`
  - `parseRange(header: string | null, size: number): { offset: number; length: number } | "unsatisfiable" | null`
  - `contentDisposition(fileName: string, inline: boolean): string`
- A recording's `groupName` is an ISO date (`2026-04-28`), so it sorts correctly. Pages show it as "28 April 2026".

- [ ] **Step 1: Write the failing tests.**

```ts
assert.equal(parseRange(null, 1000), null);
assert.deepEqual(parseRange("bytes=0-", 1000), { offset: 0, length: 1000 });
assert.deepEqual(parseRange("bytes=100-199", 1000), {
  offset: 100,
  length: 100,
});
assert.deepEqual(parseRange("bytes=900-5000", 1000), {
  offset: 900,
  length: 100,
});
assert.deepEqual(parseRange("bytes=-500", 1000), { offset: 500, length: 500 });
assert.equal(parseRange("bytes=1000-", 1000), "unsatisfiable");
assert.equal(parseRange("bytes=0-1,5-6", 1000), null); // send the whole file

assert.deepEqual(fileTypeFor("Bass.MP3"), {
  contentType: "audio/mpeg",
  inline: true,
});
assert.equal(fileTypeFor("page.html"), null);
assert.equal(fileTypeFor("logo.svg"), null);
assert.equal(fileTypeFor("no-extension"), null);

assert.equal(
  contentDisposition('Noël "live" 🎵.mp3', false),
  "attachment; filename=\"No_l _live_ _.mp3\"; filename*=UTF-8''No%C3%ABl%20%22live%22%20%F0%9F%8E%B5.mp3",
);
```

Accept mp3, m4a, wav, pdf, jpg, jpeg, png and webp as inline; doc, docx, xls, xlsx, ppt, pptx and txt as downloads. Also test each query's order, `groupFiles` with a mix of named and unnamed groups, and that `matchesSearch` ignores case, accents and apostrophes ("cant buy" matches "Can't Buy Me Love") and also searches `credit`.

- [ ] **Step 2: Run** `npm test` → FAIL. **Implement. Run** again → PASS.
- [ ] **Step 3: Build the file route.** Look up by `id`, not by R2 key. Return 404 if the row or object is missing, 416 with `Content-Range: bytes */size` if unsatisfiable, and 206 or 200 otherwise. Always send `Accept-Ranges`, `Content-Length`, `Content-Type` from the database, `X-Content-Type-Options: nosniff` and `Cache-Control: private, max-age=3600`. `?download` forces an attachment. Support `HEAD`.
- [ ] **Step 4: Build the pages** as sketched in the spec. Track rows show the part, the label if there is one, `<audio controls preload="none">` and a download link. Give each player an `aria-label` such as "Lead, predominant". Starting one player pauses the others. Search is a small client script that uses `matchesSearch` on the rendered list and says "No songs match." when empty. Empty pages say "No songs yet.", "No recordings yet." or "No documents yet."
- [ ] **Step 5: Extend the seed** with a song that has two track groups, a song with no files, one recording and one document, all made up.
- [ ] **Step 6: Check** in the dev server at 375 px and desktop widths, with a real MP3 put in local R2: playing, skipping, downloading and search. A signed-out request for a file under `wrangler dev` → 403.
- [ ] **Step 7: Commit** `Add members' song library`.

---

### Task 8: Manage songs and files

**Files:**

- Create: `src/pages/members/admin/songs/index.astro`, `src/pages/members/admin/songs/[id].astro`, `src/pages/members/admin/recordings.astro`, `src/pages/members/admin/documents.astro`, `src/pages/members/admin/files.ts`, `src/components/members/Uploader.astro`, `src/lib/members/uploads.ts`
- Test: `src/lib/members/uploads.test.ts`, plus additions to `library.test.ts`

**Interfaces:**

- Consumes: Task 7.
- Produces:
  - in `library.ts`: `createSong`, `updateSong`, `updateFile`, `moveFile(db, id, "up" | "down")`, `listSuggestions(db): Promise<{ parts: string[]; labels: string[]; groups: string[] }>`
  - in `uploads.ts`, with `bucket` typed as the small part of `R2Bucket` used:
    - `saveUpload(db, bucket, input: { fileName; sizeBytes; kind; songId; part; label; groupName; body: ReadableStream }): Promise<{ ok: true; id: string } | { ok: false; reason: "type" | "size" | "song" | "failed" }>`
    - `deleteFile(db, bucket, id): Promise<boolean>`
    - `deleteSong(db, bucket, id): Promise<boolean>`

- [ ] **Step 1: Write the failing tests**, using `createTestDb()` and an in-memory bucket:
  - a valid upload stores the object under a random key that doesn't contain the file name, with the content type from `fileTypeFor`
  - `.html` → `"type"`; 95,000,001 bytes → `"size"`; an unknown song → `"song"`. None of these touch the bucket
  - if the bucket write throws → `"failed"` and there is no row
  - if the database insert throws → `"failed"` and the object is removed
  - new files go last in `position`
  - `deleteFile` removes the row before the object, so a failure can never leave a broken link
  - `deleteSong` removes its files and their objects, and no others
  - `moveFile` swaps with its neighbour within the same group, and does nothing at the ends
- [ ] **Step 2: Run** `npm test` → FAIL. **Implement. Run** again → PASS.
- [ ] **Step 3: Build the endpoint** `PUT /members/admin/files`: raw file as the body, details in the query string. Reject a missing or oversized `Content-Length` before reading the body. Stream it; never load the whole file into memory. Return JSON.
- [ ] **Step 4: Build the uploader.** Choose several files, then set kind, part, label and group on each, with a "Use for all" option for group. Part, label and group are text boxes with a `datalist` of suggestions, never fixed menus. Upload two at a time with progress for each. A failure shows its reason and a "Try again" button on that row, and the others continue. Warn before leaving the page mid-upload.
  - Messages: "This file type isn't supported." / "This file is over 95 MB. Try exporting it as an MP3." / "This didn't upload. Try again."
- [ ] **Step 5: Build the pages.** Add and edit songs (title, credit, notes, current), edit and reorder files, and delete with a confirmation: "Delete Songbird and its 28 files? This can't be undone." Recordings use a date box for the rehearsal.
- [ ] **Step 6: Check locally:** upload five files at once with one `.html` among them; upload `Noël "live" 🎵.mp3` and download it with the same name; upload a 90 MB file; stop the server mid-batch and check that no broken entries appear.
- [ ] **Step 7: Commit** `Add song and file management`, open pull request 3, and after merging upload, play and delete one file live.

---

### Task 9: Import from Drive

**Files:**

- Create: `src/lib/members/drive-import.ts`, `scripts/import-drive.ts`
- Test: `src/lib/members/drive-import.test.ts`
- Modify: `.gitignore` (add `/import/`)

**Interfaces:**

- Produces: `describeDriveFile(path: string): { kind; song: string | null; isCurrent: boolean; part: string | null; label: string | null; group: string | null } | null`. `path` is relative to the "York City Harmonisers" folder. `null` means skip.

- [x] **Step 1: Write the failing tests.** Expected results, all for paths under `Repertoire/` unless shown:

| Path                                                                      | Song                             | Part     | Label       | Group                       |
| ------------------------------------------------------------------------- | -------------------------------- | -------- | ----------- | --------------------------- |
| `New York, New York/New York, New York - Lead Predominant.mp3`            | New York, New York               | Lead     | predominant |                             |
| `New York, New York/New York, New York.mp3`                               | New York, New York               | Full mix |             |                             |
| `God Only Knows/GOK - Bb Major (Chorus key)/GOK - Baritone Left (Bb).mp3` | God Only Knows                   | Baritone | left        | GOK - Bb Major (Chorus key) |
| `God Only Knows/GOK - A Major/God Only Knows - No Tenor.mp3`              | God Only Knows                   | Tenor    | missing     | GOK - A Major               |
| `Songbird/Metronome Teach Tracks/Bass Missing Metro.mp3`                  | Songbird                         | Bass     | missing     | Metronome Teach Tracks      |
| `Can't Buy Me Love/CBML Left Predominant/Bari.mp3`                        | Can't Buy Me Love                | Baritone |             | CBML Left Predominant       |
| `Christmas Repertoire/We Wish You a Merry Christmas/WWYAMC BARI.mp3`      | We Wish You a Merry Christmas    | Baritone |             |                             |
| `The Parting Glass/THE-PARTING-GLASS-SOP.mp3`                             | The Parting Glass                | Soprano  |             |                             |
| `ARCHIVED/Music of the Night/Audition Section/BaritonePredom(cut).mp3`    | Music of the Night (not current) | Baritone | predominant | Audition Section            |
| `Songbird/SONGBIRD.pdf`                                                   | Songbird (score)                 |          |             |                             |

Also: `Recordings/<folder containing 28-04-26>/4 Parting Glass.mp3` is a recording with group `2026-04-28`. `Resources/**/*.pdf` is a document. Everything under `Meeting Minutes/` and `Google Forms/`, and every type `fileTypeFor` rejects, → `null`.

- [x] **Step 2: Run** `npm test` → FAIL. **Implement**, removing the song's name before looking for part names so that titles can't be mistaken for parts. **Run** again → PASS.
- [x] **Step 3: Write the script** with two commands:
  - `node scripts/import-drive.ts list <folder>` writes `import/files.tsv` (song, current, kind, group, part, label, path, file ID; the order of the lines gives each position, and the file ID gives the R2 key) and prints totals. It changes nothing else.
  - `node scripts/import-drive.ts upload <folder> [--remote]` reads the corrected list, uploads with `wrangler r2 object put`, four at a time, then adds the database rows with one `wrangler d1 execute --file` using `ON CONFLICT (id) DO NOTHING` (`INSERT OR IGNORE` would also hide real errors). IDs come from the list, so running it again after a failure is safe. Without `--remote` it uses local storage.
  - Rules for both commands, each with a test where it is code:
    - The content type comes only from `fileTypeFor`, for the database row and the stored file. Test that every row's type comes out of `servedType` unchanged.
    - Song and file IDs are stable and look like UUIDs, for example made from a hash of the path, so that a second run adds nothing twice. Before uploading, stop and list any song in the database that has the same title but another ID, as it was added by hand.
    - A recording's group is a real date, written `2026-04-28`. Refuse any that isn't.
    - Title, part, label and group are within the edit forms' limits (`maxLengths` in `library.ts`). Refuse longer ones rather than cutting them short.
    - Files are listed in the order they should appear, including the order of the groups, and `position` follows the list. The first file of each group decides where the group goes.
- [x] **Step 4: Check locally** with a small made-up folder, running `upload` twice: no duplicates.
- [x] **Step 5: Commit** `Add Drive import script`. Check with `git status` that nothing under `import/` is staged.
- [x] **Step 6 (Peter): Run it.** Download the folder from Drive, run `list`, and compare with the expected 174 files (146 tracks, 16 scores, 11 recordings, 1 document). Have the music team correct `import/files.tsv` in a spreadsheet, try it locally, then run `upload` with `--remote`.

---

### Task 10: Launch

**Files:**

- Create: `docs/members-area.md`, `src/pages/members-privacy.astro` (public, so people can read it before signing in)
- Modify: `src/components/Header.astro`, `AGENTS.md`, `README.md`, `CONTRIBUTING.md` if needed

- [x] **Step 1: Write `docs/members-area.md`** in plain English: adding and removing people, adding songs and files, what can't be undone, keeping your own copies of uploads, first admin and lock-out recovery (add to the Access group, then the database command), restoring the database (7 days), the 50-person limit, and who has Cloudflare access.
- [x] **Step 2: Write the privacy note**, linked from `MembersLayout`: what is held (name and email address), why (to control access), who provides the service (Cloudflare), how long it is kept (Cloudflare keeps its own record of anyone who has signed in, which can't be deleted), and who to contact. Mark it as a draft in the pull request, for the committee to approve before launch.
- [x] **Step 3: Update `AGENTS.md` and `README.md`.** Both say there is no server-side code or database. Describe the gate, `src/lib/members/`, local setup, migrations, and two rules: every on-demand route is gated by `src/middleware.ts`, and nothing private is ever committed.
- [x] **Step 4: Add the link** `{ href: "/members", label: "Members" }` to `navLinks`. Check the phone menu, and that the desktop header still fits at 1024 px.
- [x] **Step 5: Commit** `Launch members' area` and open pull request 4.
- [ ] **Step 6: Run the launch checks**, live, before telling members:
  - signed out, stranger, member and admin, each tried on a page, a file, an upload and a form
  - a removed member losing access while signed in
  - the `workers.dev` address refusing a page and a file
  - a track playing and skipping on an iPhone and an Android phone
- [ ] **Step 7 (Peter): Hand over.** Add the members, send them the message, and check that at least two people are admins. Once members have moved over, the four Drive owners turn off public links, and decide separately when to delete their originals.
