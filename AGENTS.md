# AGENTS.md

Instructions for AI coding agents working on this repository. Human contributors should read [README.md](README.md) and [CONTRIBUTING.md](CONTRIBUTING.md); this file adds what an agent needs on top.

## Project

Website for York City Harmonisers, an a cappella choir in York, UK. Astro 5, TypeScript (strict), plain CSS, deployed to Cloudflare Workers as static assets. Cloudflare builds and deploys `main` automatically on every merge (so merging is publishing) and again every night at midnight via a cron trigger. No UI framework, no CSS framework. Public pages are static. Only `/members` runs on the server, with a D1 database and an R2 bucket for its files, behind the gate in `src/middleware.ts`.

## Commands

| Task                           | Command          |
| ------------------------------ | ---------------- |
| Install dependencies           | `npm ci`         |
| Dev server (localhost:4321)    | `npm run dev`    |
| Unit tests                     | `npm test`       |
| Type-check                     | `npm run check`  |
| Format (writes files)          | `npm run format` |
| Build (also validates content) | `npm run build`  |

Node 22 (see `.nvmrc`). Tests use Node's built-in runner (`node:test`, `node:assert/strict`) running `.ts` files directly; do not add Vitest or Jest.

If bare `node`/`npm` fail in your shell with `command not found: _nvm_load`, it is a broken nvm shell wrapper on that machine: prefix them with `command` (e.g. `command npm run build`). Don't edit shell profile files to fix it.

**Before saying a change is done, run `npm run format`, then `npm run check`, `npm test` and `npm run build`; all must pass.** CI runs the same checks (plus `npm run format:check`) on every pull request, and `main` is protected, so a failing pull request can't be merged. For visual changes, also check the page in the dev server or the built HTML in `dist/`.

## Where things live

- `src/pages/` – routes (file-based). `events/[slug].astro` and `news/[slug].astro` generate a page per content entry. `404.astro` is the page Cloudflare serves, with a 404 status, for any address with no page (`assets.not_found_handling` in `wrangler.jsonc`).
- `src/content.config.ts` – Zod schemas for the `events` and `news` collections. Content files are in `src/content/events/` and `src/content/news/`.
- `src/components/` – `.astro` components. `NextRehearsal.astro` computes the next fortnightly rehearsal **in the browser**; `FeaturedEvent.astro` shows the soonest upcoming `featured` event on the homepage.
- `src/lib/` – pure TypeScript helpers with `*.test.ts` beside them. `events.ts` holds all event date logic (past/upcoming, sorting, formatting); `photos.ts` holds the pixel size of each photograph in `public/` (add a line when you add one).
- `src/lib/members/` – the members' area: who is signed in, people, songs and files, uploads and storage. Tested against a real SQLite database (`test-db.ts`).
- `src/components/members/` – its components, such as the uploader, the file lists and the "are you sure" dialog.
- `migrations/` – the D1 database's tables. Never edit one that has been merged; add another.
- `scripts/import-drive.ts` – copies the choir's Google Drive folder into the library, from a list corrected by hand. Its working files go in `import/`, which names real files and must never be committed.
- `scripts/cloud-setup.sh` – prepares Claude Code cloud sessions (dependencies, local database), run by the hook in `.claude/settings.json`. Does nothing elsewhere.
- `scripts/seed-local.sql` – made-up people, songs and files for the local database.
- `public/assets/` – the design system, copied from the `design-taste-frontend` skill (`system.css`, `system.js`, `layout/`, `motion/`, `ui/`, `moments/`). Treat it as vendored: never edit it; restyle through tokens in `global.css`. It is in `.prettierignore`.
- `src/styles/global.css` – the choir's palette (`--p-*` tokens: navy ink, logo blue accent, Rethink Sans) and the few page rules the kit leaves to the page (`.section--flow`, `.page-head`, `.prose`, `.cover-image`).
- `public/` – static assets served from `/`.
- `docs/members-area.md` – the admins' guide to the members' area. Keep it in step with the admin pages.
- `src/pages/members-privacy.astro` – what members are told is held about them. It is public, so they can read it before signing in. Update it in the same change as anything that stores, logs or shares something new about members.
- `docs/content.md` – how to add events and news, including frontmatter fields. Keep it in sync with `src/content.config.ts`.
- `docs/superpowers/specs/`, `docs/superpowers/plans/` – design docs and implementation plans for larger features. They were written with the "superpowers" agent plugin and mention its skills; if you don't have that plugin, read them as ordinary documents and work through the plan's checkbox steps in order.
- `.github/` – CI workflow, `CODEOWNERS`, Dependabot config, pull request and issue templates.

## Conventions

- **Reuse before adding.** The design system's classes come first (see `public/assets/system.css`): layout (`.wrap`, `.section`, `.grid` with `.span-*`/`.start-*`, `.section-head`, `.stack-*`), buttons (`.btn.btn--primary` for the one main action, "Book a free trial"; `.btn.btn--secondary` otherwise; `.link` for text links), lists (`.rows`), the visit block (`.visit`), photographs (`.pl-photo`), type (`.t-label`, `.t-lead`, `.muted`). Shared components: `PlaceHero` (the first screen of a page), `NextRehearsal`, `EventCard` (a row inside `ul.event-rows`). Component-specific styles go in the component's scoped `<style>` block. Use the tokens (`var(--ink)`, `var(--action)`, `var(--s-*)`), never hard-coded colours.
- **Page shape.** The hero (`PlaceHero`) is exactly the first screen, its photograph filling what the words leave. Every other section (`main > section`) and the footer take their content's height, with a fixed gap between sections: this deliberately overrides the design system's one-section-per-screen rule (see "Section heights" in `global.css`), so don't add `--h` heights back. List and article pages use `section.section--flow`. The design decisions are in `docs/superpowers/specs/2026-12-18-site-redesign-design.md`.
- **Copy style:** plain sentences, sentence case, no exclamation marks in page copy, buttons are a verb and an object. Addresses on pages are street and district only (no postcode).
- **Logic goes in `src/lib/`** as pure functions (no `astro:content` imports) with unit tests. Pages and components should call these rather than reimplementing date or sorting logic.
- **Times are UK wall-clock time.** Always format dates with `timeZone: "Europe/London"` (use `formatEventDate`/`formatEventTime` from `src/lib/events.ts`). In frontmatter, write ISO 8601 with the UK offset in effect on that date: `+01:00` during BST, `+00:00` during GMT.
- **Public pages are static.** Anything computed in page frontmatter (e.g. which events are "past") is fixed at build time. Builds happen on every merge to `main` and nightly at midnight, so build-time dates can be up to a day stale. That is fine for day-level logic like past/upcoming events; if something must be current to the hour or minute for the visitor, it needs a client-side `<script>`, like `NextRehearsal.astro`.
- **Content schema changes** go in `src/content.config.ts`; update `docs/content.md` and any existing content files in the same change.
- **Members' area:** every page and endpoint under `/members` needs `export const prerender = false`; the build fails without it. `src/middleware.ts` decides who is an admin from the `/members/admin` route pattern, so don't use Astro Actions or server islands (`server:defer`) in members' area code: their routes have other patterns. Use plain forms and endpoints under that prefix. Read the database in the page's frontmatter (between the `---` lines), not in its template or components: the gate can't catch an error thrown there, so its message, which may hold an email address, would be logged. Never put members' files in `public/`: everything there is open to everyone. Never add HTML or SVG to `inlineTypes` in `src/lib/members/files.ts`: a file opened in the browser could then run scripts as the member. Anything that adds files must take their type from `fileTypeFor`, never from the browser or the file.
- **New pages** use `src/layouts/Layout.astro` with a `title` and `description`. If a page belongs in the main navigation, add it to `navLinks` in `src/components/Header.astro`.
- **Accessibility:** meaningful `alt` text on content images (`alt=""` for decorative ones), `aria-hidden` on decorative SVGs, semantic elements (`<time datetime>`, headings in order).
- **British English** in user-facing text ("organise", "colour", "programme").
- Style is enforced by Prettier (`.prettierrc.json`); don't hand-format or reformat unrelated files. Strict TypeScript.

## Content and copy

- Don't invent facts about the choir: events, dates, venues, prices, people, awards or quotes. If content is needed and not provided, use a clearly marked placeholder and say so in your summary.
- Don't delete past events; they appear on `/events/past`.
- Don't add large images. Resize to about 2000px on the longest side and under 500 KB before committing.

## Boundaries

- Don't run `npm run deploy` or other `wrangler` commands that change Cloudflare (deployment is automatic), and don't change `wrangler.jsonc` or `astro.config.mjs` unless asked.
- Don't add dependencies unless the task needs them; say why in your summary if you do.
- Never commit secrets, `.env`, `.dev.vars`, `dist/`, `.astro/` or `node_modules/`.
- Work on a branch, and never push or merge to `main`: anything on `main` goes live. When opening a pull request, fill in `.github/pull_request_template.md`. One feature or fix per branch; commit messages are short and imperative (`Add spring concert event`).
- For larger features, write a spec and plan in `docs/superpowers/` first (see the existing Events ones for the format) and get the human's agreement before implementing.
- If you learn a rule that future agents need, add it to this file.
