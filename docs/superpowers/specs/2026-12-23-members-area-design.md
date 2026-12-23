# Members' area: design

Status: approved by Peter on 23 December 2026.

Items marked **(proposed)** were the author's suggestions, accepted with the design.

## Why

The choir has about 25 members. Its songs and documents live in one Google Drive folder in one person's personal account. That causes three problems:

1. Members have to keep a link to hand.
2. The link works for anyone on the internet, so access can't be withdrawn when someone leaves.
3. The files use up that person's own storage allowance.

The folder holds 203 files (about 1 GB) as of 23 December 2026: 146 learning tracks and 16 scores across 15 songs, 11 rehearsal recordings, and a few committee papers, guidance documents and Google Forms. Everything audio is MP3 and nothing is over 90 MB. The files belong to four people's Google accounts, not one.

## Goals

- Members get to everything from a "Members" link on the website.
- Only current members can open anything, and removing someone takes effect on their next request.
- Files live in storage that isn't tied to someone's personal Google account.
- Admins do all day-to-day work (people, songs, files) in the browser, with no GitHub or Cloudflare access.
- Running cost of £0 a month at the current size, and little upkeep.

## Not in this version

These are wanted, but each gets its own design later, in this order:

1. A private events calendar.
2. GoCardless: showing the status of each member's direct debit.
3. Other internal tools.

Also out: committee and music team papers, Google Forms and planning sheets, which stay in Drive with sharing limited to named people **(proposed)**; members uploading files, comments, attendance, email newsletters, and moving public events or news out of Markdown.

## What would make this a failure

- Private files or members' details reachable without signing in, or committed to this repository, **which is public**.
- Admins having to update the member list in two places.
- The public site becoming slower or less reliable because of the members' area.

## Approaches considered

- **Tidy up Drive:** share with named people from a choir-owned account. Almost no work, but members would probably need Google accounts, and it can't grow into the calendar and GoCardless.
- **Members' area with Cloudflare sign-in (chosen by Peter):** Cloudflare Access emails a one-time code; the site holds the member list and files. Free up to 50 people.
- **Members' area with our own sign-in:** the same, but we would own sign-in security and email delivery. Only worth it beyond 50 people.

Supabase was ruled out as a second provider with no benefit at this size. Off-the-shelf software (such as Making Music's MM Platform) remains the fallback if nobody wants to look after code.

## How it works

```
Visitor → /members/* → Cloudflare Access → Worker (Astro page) → D1 (members, songs, file list)
                       (email + code)      checks token and     → R2 (the files)
                                           the member list
Visitor → any other page → static file, exactly as now
```

- The public site stays static. Every route under `/members` sets `prerender = false`.
- `wrangler.jsonc` needs `run_worker_first` for `/members` and `/members/*` only. Without it, the existing `not_found_handling: "404-page"` setting would show the public 404 page instead of running the members' pages. It also needs the D1 and R2 bindings. Approving this design approves those changes, and any matching ones in `astro.config.mjs`.
- **D1** (database) holds members, songs and file details. **R2** (file storage) holds the files, in a private bucket with no public address.
- Files are only ever served by a route under `/members`, which makes the same checks as a page.

### Checking who someone is

Both checks run in Astro middleware on every request under `/members`, including file downloads and form submissions:

1. **Is the sign-in genuine?** Verify the `Cf-Access-Jwt-Assertion` token's signature, issuer and audience, using the `jose` package. If it is missing or invalid, refuse with a 403. This matters because the Worker may also be reachable at addresses Access doesn't cover, such as `workers.dev`.
2. **Is this a current member?** Look up the token's email, trimmed and lower-cased, in the `members` table. If it isn't there, show a "you don't have access" page with the choir's contact address and a sign-out link.

Admin routes (`/members/admin/*`) also require `is_admin`. The check fails closed: any error means no access.

### Keeping Cloudflare's list in step

The Access policy must only allow current members. If it allowed any email address, strangers could sign in and use up the 50 free places, even though the site would then turn them away.

- The policy points at one Access group. After any change to members, the site replaces that group's whole email list, using the Cloudflare API.
- The database is the source of truth and is written first, so removal works even if the Cloudflare call fails.
- If the call fails, the admin sees "Saved, but sign-in hasn't been updated" and a "Try again" button.
- Set places to expire after one month's inactivity, so leavers' places are released.
- The API token can edit Access groups for the whole Cloudflare account. It is stored as a Worker secret with only that permission.

## Data

| Table     | Fields                                                                                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `members` | `email` (unique), `name`, `is_admin`, `created_at`                                                                                                                                                |
| `songs`   | `id`, `title`, `credit` (composer or arranger, optional), `notes` (optional), `is_current`, `created_at`                                                                                          |
| `files`   | `id`, `song_id` (empty for recordings and documents), `kind` (track, score, recording, document), `part`, `position`, `label`, `group_name`, `r2_key`, `content_type`, `size_bytes`, `created_at` |

- `part` applies to tracks and is free text, because the number and names of parts vary from song to song. The upload form suggests names already used, so spelling stays consistent, but accepts anything. There is no fixed list in the code or database.
- `position` sets the order tracks appear in within a song. Admins can change it.
- Members have no voice part recorded against them, as singers change part between songs. Every member sees every part.
- `label` says what kind of track it is: part only, predominant, left, missing, or anything else. It is free text with suggestions, like `part`.
- `group_name` (optional) keeps sets of files together. Within a song it is a track set, such as "Bb major (chorus key)", "Metronome" or "Audition section"; five of the 15 songs need this. For recordings it is the rehearsal, such as "28 April 2026".
- `r2_key` is a random ID, not the file name.
- Removing a member deletes their row. No other personal data is stored.
- Changing someone's email is removing them and adding them again.

## Pages

### For members

**`/members`: songs**

```
Songs                                   [ Search songs        ]

Current songs
  Song title                 Arranger
  Song title                 Arranger
Other songs
  Song title                 Arranger

Recordings →   Documents →
```

**`/members/songs/[id]`: one song**

```
← Songs
Song title
Arranger · notes from the music team

Learning tracks: Bb major (chorus key)
  Full mix     ▶ ───────────  Download
  Tenor        ▶ ───────────  Download
  Lead         ▶ ───────────  Download

Learning tracks: A major
  Full mix     ▶ ───────────  Download

Scores
  Full score (PDF)            Open
```

**`/members/recordings`**: rehearsal recordings grouped by rehearsal, newest first, with the same player as tracks.

**`/members/documents`**: a flat list of general documents, newest first.

- Search filters the list as you type, in the browser.
- Tracks use the browser's own audio player. The file route must support `Range` requests, or iPhones won't play them and skipping won't work.
- Every page is designed for a phone first.

### For admins

- **`/members/admin/people`**: list, add (name and email), remove, make or unmake an admin. The last admin can't be removed or demoted.
- **`/members/admin/songs`**, **`/members/admin/recordings`** and **`/members/admin/documents`**: add, edit and delete songs; upload several files at once, setting the kind, part, label and group of each; delete files.
- Deleting anything asks for confirmation and says it can't be undone. Marking a song as not current is the usual way to retire it.
- Uploads accept audio, PDF, images and common document types, up to 95 MB each (Cloudflare's limit is 100 MB per request). Each file is sent in its own request, streamed to R2, and shows its own success or failure.
- New members aren't emailed automatically. The page shows a short message for the admin to copy and send **(proposed)**.

### Shared

- Add "Members" to `navLinks` in `Header.astro`.
- Members' pages use a `MembersLayout.astro` built from the existing header and design system, without the "Book a free trial" bar and closing section. It shows the person's name, a sign-out link and, for admins, admin links.
- Follow the copy, accessibility and design rules in `AGENTS.md`.

## Security and privacy

- Send `Cache-Control: private, no-store` on pages, `private` on files, and `noindex` on everything under `/members`.
- Forms change data only by POST, with Astro's origin check left on.
- Serve uploads with `X-Content-Type-Options: nosniff`, and as downloads unless they are audio, PDF or images. Don't accept SVG or HTML.
- Never log tokens or email addresses.
- Add a short privacy note for members saying what is held (name and email), why, and who to ask about it. The choir should check the wording.
- The choir is responsible for having the right to share each score and track with members.

## Setup and running

- **Cloudflare account:** the site is currently in Peter's own account. Move the domain, Worker, automatic deployment and nightly rebuild to a choir-owned account, with at least two people able to sign in, **before** creating the database, bucket or sign-in setup **(proposed)**. This is a separate piece of work with its own steps, since a mistake could take the public site or the choir's email offline.

- **First admin, or recovery if every admin is locked out:** two documented steps by someone with Cloudflare access. Add the email to the Access group in the dashboard, then run a database command to add the person as an admin. Both are needed, because Access only lets in people in its group.
- **Database changes:** kept as migration files in the repository and applied as part of Cloudflare's deploy command, before the new version goes live.
- **Local development:** Access isn't present locally, so in the dev server only, the signed-in email comes from `.dev.vars`. Production builds must not include this shortcut. Sample data is made up.
- **Preview deployments** must not reach the live database, bucket or API token. Turn off branch previews for this Worker if they are on **(proposed)**; pull requests are already checked by CI and locally. Database changes only ever run from `main`.
- **Backups:** D1 can be restored to any minute in the last 7 days on the free plan. R2 has no equivalent, so the original files should be kept until the choir is happy, and admins should keep their own copies of new uploads.
- **Moving the files:** a one-off script imports the 174 tracks, scores, recordings and guidance PDFs from a copy downloaded from Drive.
  - It first produces a list of what each file will become (song, part, label, group) for someone in the choir to correct, and uploads only after that.
  - Take the song from the folder, not the file name, as 45 tracks don't name their song. Take the group from subfolders, which are the only place key and "left" versions are identified. Parts can be read from file names.
  - Songs in the ARCHIVED folder are imported as not current.
  - The downloaded copy and the list must not be committed, as the repository is public.
  - The script changes nothing in Drive. Afterwards, the choir turns off public links and each of the four owners decides when to delete their originals.
- `AGENTS.md`, `README.md` and `docs/` are updated, since they currently say the site has no server-side code. Add a plain-English guide for admins.

Work only Peter can do: turn on Zero Trust (it asks for a payment card), enable one-time codes, create the Access application and group, create the API token, and change the deploy command. The plan should list exact steps.

## Testing

- Unit tests with Node's runner for the pure logic in `src/lib/`: token claims, email clean-up, admin rules (including the last admin), `Range` parsing, file type rules and search.
- Before launch, check on the live setup:
  - signed out, stranger, member and admin, for pages, files and form submissions
  - a removed member losing access while still signed in
  - the `workers.dev` address and preview addresses refusing access
  - playing and skipping through a track on an iPhone and an Android phone

## Check first

These could change the plan, so prove them with a small trial before building the pages:

1. `/members` reaches the Worker in a real browser, with public pages still served as static files. Test by navigating in a browser, as `curl` may not show the 404 problem.
1. An Access application on `yorkcityharmonisers.com/members` covers both `/members` and everything below it.
1. One-time codes and API-managed groups work on the free plan. Cloudflare's pages differ on whether the limit is 50 people or none; assume 50.
1. Pages stay within the free plan's 10 ms of processing time per request. If not, stop and ask Peter whether to move to the paid plan, at $5 a month.
1. `prerender = false` works with the installed versions (Astro 7.4.14, Cloudflare adapter 14.4.10). The adapter's current online docs cover version 15, which is configured differently.

**Results, 23 December 2026: all passed on the live site.**

1. `/members` reached the Worker in a real browser, and the public pages were unchanged.
1. One Access application, with `/members` and `/members/*` as destinations, covered both. The `workers.dev` address skips Access, and the site's own check refused `/members` there.
1. One-time codes worked, and a group changed through the API took effect. A code never arrived for an address outside the group. An address in the group but not in the site's member list got the no-access page. Signing out ended the session. The 50-person limit wasn't tested.
1. Over 27 loads, `/members` typically used 1 ms of processing time and at most 9 ms. That is close to the limit, so measure again once the library and uploads are built.
1. `prerender = false` worked with the installed versions.

## Left to the builder

File layout, query code, exact visual details within the design system, session length (as long as Access allows, up to a month), and error wording.
