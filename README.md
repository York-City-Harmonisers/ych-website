# York City Harmonisers website

The website for [York City Harmonisers](https://github.com/York-City-Harmonisers), a mixed-voice a cappella choir based in York.

It is built with [Astro](https://astro.build) and hosted on [Cloudflare Workers](https://developers.cloudflare.com/workers/). Public pages are static. Only the members' area (`/members`) runs on the server, where `src/middleware.ts` checks who is asking before anything is shown.

## Quick start

You need **Node.js 22** (the exact version is in `.nvmrc`) and npm.

```bash
nvm use
```

```bash
npm install
```

```bash
npm run dev
```

The dev server runs at <http://localhost:4321> and reloads when you save.

### Members' area

The members' area needs a local database and someone to be signed in as. Set both up once, with made-up people:

```bash
cp .dev.vars.example .dev.vars
```

```bash
npx wrangler d1 migrations apply ych-members --local
```

```bash
npx wrangler d1 execute ych-members --local --file scripts/seed-local.sql
```

Then open <http://localhost:4321/members>. To see it as someone else, change the email address in `.dev.vars`.

The made-up songs' files have no contents, so they won't play or download until you put a file of your own in local storage. For example, for one of the tracks:

```bash
npx wrangler r2 object put ych-members-files/seed-lantern-bb-mix --local --file some.mp3
```

The other names to use are the `r2_key` values in `scripts/seed-local.sql`.

### Claude Code cloud sessions

Cloud sessions set themselves up: `.claude/settings.json` runs `scripts/cloud-setup.sh` when one starts, which installs dependencies and does the members' area steps above. It does nothing on your own computer.

The cloud environment needs **Limited** network access with **Allow package managers** ticked. It needs no setup script, environment variables or secrets. Don't give it Cloudflare credentials: deployment is automatic.

## Scripts

| Command              | What it does                                                                                 |
| -------------------- | -------------------------------------------------------------------------------------------- |
| `npm run dev`        | Start the local dev server.                                                                  |
| `npm run build`      | Build the site into `dist/`. Fails on invalid content, or if members' files would be public. |
| `npm test`           | Run the unit tests (Node's built-in test runner, `*.test.ts` files).                         |
| `npm run check`      | Type-check `.astro` and `.ts` files.                                                         |
| `npm run format`     | Format everything with Prettier (`format:check` only reports).                               |
| `npm run preview`    | Build, then serve `dist/client/` through Wrangler, as Cloudflare would.                      |
| `npm run deploy`     | Manual deploy to Cloudflare. Not normally needed; see Deployment.                            |
| `npm run cf-typegen` | Regenerate Cloudflare Worker types.                                                          |

## Project layout

```
src/
  pages/            Routes. Each .astro file is a page (file-based routing).
    events/         /events, /events/past, /events/[slug]
    news/           /news, /news/[slug]
    members/        The members' area, run on the server
  components/       Reusable .astro components (Header, Footer, EventCard, …)
  layouts/          Layout.astro: the page shell (head, header, footer)
  content/
    config.ts       Schemas for the content collections
    events/         One Markdown file per event
    news/           One Markdown file per news post
  lib/              Plain TypeScript helpers, with *.test.ts unit tests
  styles/global.css The choir's palette and page rules (the design system is in public/assets/)
migrations/         The members' area's database tables
public/             Static files served as-is (images, favicon)
docs/               Contributor docs, design specs and implementation plans
.github/            CI workflow, code owners, pull request and issue templates
```

## Common tasks

- **Add or edit an event or news post:** see [docs/content.md](docs/content.md). No code changes are needed.
- **Manage people, songs and files in the members' area:** see [docs/members-area.md](docs/members-area.md). It's all done in the browser.
- **Change a page:** edit the matching file in `src/pages/`.
- **Change site-wide styles:** change the palette tokens in `src/styles/global.css`; the design system itself is vendored in `public/assets/` and is not edited.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the branch and pull request workflow. If you use an AI coding agent, it should read [AGENTS.md](AGENTS.md), which most agents pick up automatically.

## Checks

Every pull request runs formatting, type-checking, unit tests and a build in GitHub Actions (`.github/workflows/ci.yml`). Run the same checks locally before pushing:

```bash
npm run format:check && npm run check && npm test && npm run build
```

## Deployment

**Cloudflare deploys the site automatically**, in two ways:

- **On every merge to `main`.** Cloudflare watches this repository and builds and deploys `main` to the live site.
- **Every night at midnight.** A Cloudflare cron trigger rebuilds and redeploys `main`, even when nothing has changed, so date-based content stays current.

You don't need Cloudflare access or to run `npm run deploy` yourself. Merging a pull request is publishing it.

Public pages are static (`output: "static"` in `astro.config.mjs`): the build writes them to `dist/client/`. The members' area is built into `dist/server/` and runs on each request. The Cloudflare adapter generates the Wrangler config (based on `wrangler.jsonc`) that deploys both.

Because public pages are static, **dates are evaluated when the site is built**. An event moves from "Upcoming" to "Past", and the homepage's featured event changes, only when the site is next rebuilt. The nightly rebuild means this happens by the following day at the latest: an event that finishes this evening shows as "Past" from midnight. A merge to `main` updates it sooner. The "Next rehearsal" card is the exception: it is calculated in the visitor's browser.
