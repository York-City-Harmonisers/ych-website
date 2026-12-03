# Events Feature Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an Events feature (upcoming events page, past events page, event detail pages, homepage highlight for featured events, nav entry) to the York City Harmonisers Astro site.

**Architecture:** A new `events` Astro content collection (markdown files, same shape as the existing `news` collection) backs three new pages — `/events` (upcoming), `/events/past`, and `/events/[slug]` — plus a homepage section that surfaces the next upcoming "featured" event. A small pure-function module (`src/lib/events.ts`) centralizes the "is this event in the past?" / sorting / date-formatting logic so it isn't duplicated across pages, and is the one part of this feature with real unit tests. Before any events pages are written, the hero-banner / back-link / empty-state / prose-content CSS that the existing `news` pages currently duplicate locally is extracted into shared classes in `global.css`, and the `news` pages are migrated to use them — so the new events pages (and the news pages) share one definition instead of five copies.

**Tech Stack:** Astro 5 (content collections, `.astro` components), TypeScript, Zod (via `astro:content`), plain CSS (no framework). No JS test runner is configured in this repo — see Global Constraints.

**Design doc:** `docs/superpowers/specs/2026-07-09-events-feature-design.md`

## Global Constraints

- **Shell quirk in this environment:** the interactive shell has a broken `node`/`npm` wrapper function left over from an nvm shell integration (calling bare `node` or `npm` recurses into itself and fails with `command not found: _nvm_load`). Always prefix these commands with `command`, e.g. `command npm run build`, `command node --test ...`. This is a shell-session issue, not a project issue — do not "fix" it by editing shell profile files.
- **No test framework is configured in this repo** (no vitest/jest, `package.json` has no `test` script). This plan uses Node's built-in test runner (`node --test`, works directly on `.ts` files with this repo's Node version) for the one pure-logic module being added (`src/lib/events.ts`). For `.astro` pages/components, which have no existing test infra to hook into, verification is `command npm run build` succeeding plus `grep` checks against the generated static HTML in `dist/` — this is the closest deterministic equivalent available, on top of a final manual browser check.
- **UK event times:** store `date`/`endDate` in event frontmatter as UTC instants (ISO 8601 with a trailing `Z`) that represent the correct UK wall-clock time for that calendar date (subtract 1 hour for dates in British Summer Time, roughly late March–late October; use the UTC value as-is for GMT dates). Always render dates/times with an explicit `timeZone: "Europe/London"` so the displayed time is correct for every visitor regardless of their own timezone or the timezone of the machine that built the site. This mirrors the existing `src/components/NextRehearsal.astro` component's approach (see its header comment).
- **Shared page-chrome classes (defined in Task 2):** once Task 2 lands, `.hero-gradient`, `.page-hero`, `.detail-hero`, `.detail-date`, `.back-link`, `.empty`, `.section--accent`, `.cover-image`, `.events-list`, and `.prose` are global classes in `src/styles/global.css`. Every later task that needs hero banners, back-links, empty states, a cover image, an event/post list, or rendered-markdown body styling **must use these classes**, not re-declare local equivalents. Component-level card styling (e.g. `EventCard.astro`'s `.event-card`) is a different concern and stays local — only the hero/chrome/prose family described above is shared.
- **Follow existing patterns otherwise:** this feature is structurally a clone of the existing `news` collection + `/news` + `/news/[slug]` pages (see `src/content/config.ts`, `src/pages/news/index.astro`, `src/pages/news/[slug].astro`). Reuse shared classes from `src/styles/global.css` (`.card`, `.btn`, `.btn-primary`, `.btn-outline`, `.btn-white`, `.section`, `.container`) rather than inventing new ones where an existing one already fits.

---

### Task 1: Events content collection schema + sample content

**Files:**

- Modify: `src/content/config.ts`
- Create: `src/content/events/autumn-showcase-concert-2026.md`
- Create: `src/content/events/community-carol-sing-along-2026.md`
- Create: `src/content/events/harrogate-music-festival-prelims-2026.md`

**Interfaces:**

- Produces: an `events` content collection queryable via `getCollection("events")` / `getEntry("events", slug)`, with entries shaped as `{ slug: string; data: { title: string; date: Date; endDate?: Date; location: string; summary: string; ticketUrl?: string; image?: string; featured: boolean } }`. Every later task depends on this schema and on there being at least one upcoming-featured, one upcoming-non-featured, and one past event in the collection.

- [ ] **Step 1: Add the `events` collection schema**

Replace the full contents of `src/content/config.ts` with:

```ts
import { defineCollection, z } from "astro:content";

const news = defineCollection({
  type: "content",
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    summary: z.string(),
    image: z.string().optional(),
  }),
});

const events = defineCollection({
  type: "content",
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    endDate: z.coerce.date().optional(),
    location: z.string(),
    summary: z.string(),
    ticketUrl: z.string().url().optional(),
    image: z.string().optional(),
    featured: z.boolean().default(false),
  }),
});

export const collections = { news, events };
```

- [ ] **Step 2: Create the featured, upcoming sample event**

Create `src/content/events/autumn-showcase-concert-2026.md`:

```md
---
title: "Autumn Showcase Concert"
date: 2026-09-19T18:45:00Z
endDate: 2026-09-19T20:45:00Z
location: "Clifton Moor Church, Rivelin Way, York, YO30 4WD"
summary: "Our biggest concert of the year, featuring our full repertoire of barbershop, rock, and musical theatre favourites."
ticketUrl: "https://www.eventbrite.co.uk/e/autumn-showcase-concert-example"
image: "/harrogate2025.jpg"
featured: true
---

Join York City Harmonisers for an evening of thrilling a cappella music as we showcase everything we've been working on this year.

## What to expect

Expect a night of barbershop classics, rock anthems, and musical theatre favourites — all performed live by our full mixed-voice choir.

Doors open at 19:15, with the show starting promptly at 19:45. [Grab your tickets](https://www.eventbrite.co.uk/e/autumn-showcase-concert-example) before they sell out!
```

- [ ] **Step 3: Create the non-featured, upcoming, free sample event**

Create `src/content/events/community-carol-sing-along-2026.md`:

```md
---
title: "Community Carol Sing-Along"
date: 2026-12-12T19:00:00Z
location: "St Helen's Square, York"
summary: "Join us for free festive carols in the city centre — all welcome to sing along."
---

We're heading back out into the city centre to spread some festive cheer! Grab a hot drink, bring the family, and join in with our favourite carols.

This is a free, drop-in event — no ticket required. Just turn up and sing!
```

- [ ] **Step 4: Create the past sample event**

Create `src/content/events/harrogate-music-festival-prelims-2026.md`:

```md
---
title: "Harrogate Music Festival — Prelims"
date: 2026-03-14T14:00:00Z
location: "Harrogate Theatre, Oxford Street, Harrogate, HG1 1QT"
summary: "We competed in the community choir category at this year's Harrogate Music Festival — and came away with the trophy!"
ticketUrl: "https://www.harrogatemusicfestival.org/"
featured: true
---

Six of our members travelled to Harrogate to compete in the community choir category, performing two contrasting pieces in front of an adjudicator and a packed theatre.

## The result

We're thrilled to say we won our category! Huge congratulations to everyone involved.
```

- [ ] **Step 5: Verify the schema validates all three files**

Run: `command npm run build`

Expected: the build completes with no Zod/content errors (look for a `[content] Synced content` line and no thrown error mentioning `events` or `ZodError`). There are no pages consuming the collection yet, so no new routes appear in the "prerendering static routes" output — that's expected at this step.

- [ ] **Step 6: Commit**

```bash
git add src/content/config.ts src/content/events/
git commit -m "$(cat <<'EOF'
Add events content collection with sample data

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Extract shared page-chrome styles; migrate `news` pages onto them

**Files:**

- Modify: `src/styles/global.css`
- Modify: `src/pages/news/index.astro`
- Modify: `src/pages/news/[slug].astro`

**Interfaces:**

- Produces (global CSS classes, used by Tasks 4–7 as well as the migrated `news` pages):
  - `.hero-gradient` — the purple gradient background + white text, applied alongside a padding variant.
  - `.page-hero` — list-page hero padding (4rem block); expects `.eyebrow`, `h1`, `p` children.
  - `.detail-hero` — detail-page hero padding (3.5rem block); expects an `h1` child.
  - `.detail-date` — small uppercase date/time label used in a detail-page hero.
  - `.back-link` — the "← All X" link style used in hero banners.
  - `.empty` — empty-state paragraph style.
  - `.section--accent` — accent-tinted section background.
  - `.cover-image` — full-width 360px-tall cover image below a hero.
  - `.events-list` — vertical list layout (flex column, 2rem gap) for card lists.
  - `.prose` — rendered-markdown body styling (headings, paragraphs, lists, links, blockquotes), replaces the old `.post-content` scoped rules.

- [ ] **Step 1: Add the shared classes to `global.css`**

In `src/styles/global.css`, add this new section directly after the existing `/* ── Cards ── */` block (before `/* ── Forms ── */`):

```css
/* ── Page chrome (hero banners, back-links, empty states) ──── */
.hero-gradient {
  background: linear-gradient(
    135deg,
    var(--color-primary) 0%,
    var(--color-primary-light) 100%
  );
  color: #fff;
}

.page-hero {
  padding-block: 4rem;
}

.page-hero .eyebrow {
  text-transform: uppercase;
  letter-spacing: 0.1em;
  font-size: 0.8rem;
  font-weight: 700;
  opacity: 0.7;
  margin-bottom: 0.5rem;
  max-width: none;
}

.page-hero h1 {
  color: #fff;
  margin-bottom: 0.75rem;
}

.page-hero p {
  opacity: 0.85;
  font-size: 1.1rem;
}

.detail-hero {
  padding-block: 3.5rem;
}

.detail-hero h1 {
  color: #fff;
  margin-bottom: 0.75rem;
}

.detail-date {
  display: block;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  opacity: 0.7;
  margin-bottom: 0.5rem;
}

.back-link {
  display: inline-block;
  font-size: 0.85rem;
  font-weight: 600;
  opacity: 0.7;
  margin-bottom: 1rem;
  color: #fff;
  transition: opacity 0.15s ease;
}

.back-link:hover {
  opacity: 1;
}

.empty {
  color: var(--color-text-muted);
  font-size: 1.1rem;
}

.section--accent {
  background: var(--color-accent);
}

.cover-image {
  height: 360px;
  width: 100%;
  object-fit: cover;
  display: block;
}

.events-list {
  display: flex;
  flex-direction: column;
  gap: 2rem;
}

/* ── Prose (rendered markdown body) ───────────────────────── */
.prose {
  max-width: 700px;
}

.prose h2 {
  color: var(--color-primary);
  margin-top: 2rem;
  margin-bottom: 0.75rem;
}

.prose h3 {
  margin-top: 1.5rem;
  margin-bottom: 0.5rem;
}

.prose p {
  margin-bottom: 1rem;
  max-width: 65ch;
}

.prose ul,
.prose ol {
  margin-bottom: 1rem;
  padding-left: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.prose ul li {
  list-style: disc;
}

.prose ol li {
  list-style: decimal;
}

.prose a {
  color: var(--color-primary);
  font-weight: 600;
  text-decoration: underline;
}

.prose blockquote {
  border-left: 4px solid var(--color-primary);
  padding-left: 1.25rem;
  color: var(--color-text-muted);
  font-style: italic;
  margin-block: 1.5rem;
}
```

- [ ] **Step 2: Migrate `src/pages/news/index.astro` onto the shared classes**

Replace the full contents of `src/pages/news/index.astro` with:

```astro
---
import Layout from "../../layouts/Layout.astro";
import { getCollection } from "astro:content";

const posts = (await getCollection("news")).sort(
  (a, b) => b.data.date.valueOf() - a.data.date.valueOf(),
);
---

<Layout
  title="News"
  description="The latest news and updates from York City Harmonisers."
>
  <!-- ── Page hero ─────────────────────────────────────────── -->
  <section class="page-hero hero-gradient">
    <div class="container">
      <p class="eyebrow">What's happening</p>
      <h1>News &amp; updates</h1>
      <p>Stay up to date with concerts, achievements, and choir life.</p>
    </div>
  </section>

  <!-- ── Posts ─────────────────────────────────────────────── -->
  <section class="section">
    <div class="container">
      {posts.length === 0 ? (
        <p class="empty">No posts yet — check back soon!</p>
      ) : (
        <ul class="posts-list">
          {posts.map((post) => (
            <li>
              <a
                href={`/news/${post.slug}`}
                class={`post-card card${post.data.image ? "" : " no-image"}`}
              >
                {post.data.image && (
                  <img class="post-image" src={post.data.image} alt="" />
                )}
                <div class="post-body">
                  <time
                    class="post-date"
                    datetime={post.data.date.toISOString()}
                  >
                    {post.data.date.toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </time>
                  <h2>{post.data.title}</h2>
                  <p>{post.data.summary}</p>
                  <span class="read-more">Read more →</span>
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  </section>
</Layout>

<style>
  .posts-list {
    display: flex;
    flex-direction: column;
    gap: 2rem;
  }

  .post-card {
    display: grid;
    grid-template-columns: 280px 1fr;
    text-decoration: none;
    color: inherit;
  }

  .post-card.no-image {
    grid-template-columns: 1fr;
  }

  .post-image {
    height: 100%;
    min-height: 200px;
    object-fit: cover;
    width: 100%;
  }

  .post-body {
    padding: 2rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .post-date {
    font-size: 0.8rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--color-primary);
  }

  .post-body h2 {
    font-size: 1.375rem;
  }

  .post-body p {
    color: var(--color-text-muted);
    font-size: 0.95rem;
    margin-top: 0.25rem;
  }

  .read-more {
    color: var(--color-primary);
    font-weight: 700;
    font-size: 0.9rem;
    margin-top: 0.5rem;
  }

  @media (max-width: 700px) {
    .post-card {
      grid-template-columns: 1fr;
    }
    .post-image {
      height: 200px;
    }
    .post-body {
      padding: 1.25rem;
    }
  }
</style>
```

(The only differences from the current file: `class="page-hero hero-gradient"` on the hero `<section>`, and the `<style>` block no longer declares `.page-hero`, `.page-hero .eyebrow`, `.page-hero h1`, `.page-hero p`, or `.empty` — those now come from `global.css`.)

- [ ] **Step 3: Migrate `src/pages/news/[slug].astro` onto the shared classes**

Replace the full contents of `src/pages/news/[slug].astro` with:

```astro
---
import Layout from "../../layouts/Layout.astro";
import { getCollection, getEntry } from "astro:content";

export async function getStaticPaths() {
  const posts = await getCollection("news");
  return posts.map((post) => ({
    params: { slug: post.slug },
  }));
}

const { slug } = Astro.params;
const post = await getEntry("news", slug);

if (!post) {
  return Astro.redirect("/news");
}

const { Content } = await post.render();
---

<Layout title={post.data.title} description={post.data.summary}>
  <!-- ── Post hero ──────────────────────────────────────────── -->
  <section class="post-hero hero-gradient detail-hero">
    <div class="container">
      <a href="/news" class="back-link">
        ← All news
      </a>
      <time
        class="post-date detail-date"
        datetime={post.data.date.toISOString()}
      >
        {post.data.date.toLocaleDateString("en-GB", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })}
      </time>
      <h1>{post.data.title}</h1>
      <p class="post-summary">{post.data.summary}</p>
    </div>
  </section>

  {post.data.image && <img class="cover-image" src={post.data.image} alt="" />}

  <!-- ── Post content ───────────────────────────────────────── -->
  <article class="section">
    <div class="container prose">
      <Content />
    </div>
  </article>

  <!-- ── More news ──────────────────────────────────────────── -->
  <section class="more-news section--accent section">
    <div class="container">
      <a href="/news" class="btn btn-primary">
        ← Back to all news
      </a>
    </div>
  </section>
</Layout>

<style>
  .post-summary {
    font-size: 1.1rem;
    opacity: 0.85;
    max-width: 60ch;
  }
</style>
```

(This drops the local `.post-hero` background/padding rule, `.back-link`/`.back-link:hover`, the hero `.post-date` rule, `.post-hero h1`, `.post-cover` — renamed usage to the shared `.cover-image` — the whole `.post-content :global(...)` block — replaced by `class="prose"` — and `.section--accent`. Only `.post-summary` remains, since it isn't shared with anything else.)

- [ ] **Step 4: Build and verify no regressions**

Run: `command npm run build`

Then run:

```bash
grep -q "News &amp; updates" dist/news/index.html && echo "OK: news index heading intact"
grep -q "hero-gradient" dist/news/index.html && echo "OK: news index uses shared hero class"
grep -q "We've moved" dist/news/weve-moved-may-2026/index.html && echo "OK: news detail title intact"
grep -q "hero-gradient" dist/news/weve-moved-may-2026/index.html && echo "OK: news detail uses shared hero class"
grep -q "cover-image" dist/news/weve-moved-may-2026/index.html && echo "OK: news detail cover image uses shared class"
```

Expected output: all five lines start with "OK:". (A full visual check of `/news` and `/news/weve-moved-may-2026` happens in the final manual-verification task.)

- [ ] **Step 5: Commit**

```bash
git add src/styles/global.css "src/pages/news/index.astro" "src/pages/news/[slug].astro"
git commit -m "$(cat <<'EOF'
Extract shared page-chrome styles from news pages

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Event date helper functions (with unit tests)

**Files:**

- Create: `src/lib/events.test.ts`
- Create: `src/lib/events.ts`

**Interfaces:**

- Consumes: nothing (pure functions, no Astro/astro:content imports — keeps this module trivially unit-testable).
- Produces (used by Tasks 4–7):
  - `export interface EventDates { date: Date; endDate?: Date }`
  - `export function isPastEvent(event: EventDates, now?: Date): boolean`
  - `export function compareByDateAsc(a: EventDates, b: EventDates): number`
  - `export function compareByDateDesc(a: EventDates, b: EventDates): number`
  - `export function formatEventDate(date: Date): string`
  - `export function formatEventTime(date: Date): string`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/events.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isPastEvent,
  compareByDateAsc,
  compareByDateDesc,
  formatEventDate,
  formatEventTime,
} from "./events.ts";

test("isPastEvent: false when the event is in the future", () => {
  const now = new Date("2026-07-09T12:00:00Z");
  const event = { date: new Date("2026-07-10T19:00:00Z") };
  assert.equal(isPastEvent(event, now), false);
});

test("isPastEvent: true when the event is in the past", () => {
  const now = new Date("2026-07-09T12:00:00Z");
  const event = { date: new Date("2026-01-01T19:00:00Z") };
  assert.equal(isPastEvent(event, now), true);
});

test("isPastEvent: uses endDate over date when present", () => {
  const now = new Date("2026-07-09T21:00:00Z");
  // Started in the past but hasn't ended yet
  const event = {
    date: new Date("2026-07-09T18:00:00Z"),
    endDate: new Date("2026-07-09T22:00:00Z"),
  };
  assert.equal(isPastEvent(event, now), false);
});

test("compareByDateAsc: sorts earliest first", () => {
  const a = { date: new Date("2026-08-01T00:00:00Z") };
  const b = { date: new Date("2026-07-01T00:00:00Z") };
  assert.ok(compareByDateAsc(a, b) > 0);
  assert.ok(compareByDateAsc(b, a) < 0);
});

test("compareByDateDesc: sorts latest first", () => {
  const a = { date: new Date("2026-08-01T00:00:00Z") };
  const b = { date: new Date("2026-07-01T00:00:00Z") };
  assert.ok(compareByDateDesc(a, b) < 0);
  assert.ok(compareByDateDesc(b, a) > 0);
});

test("formatEventDate: formats as a full UK date", () => {
  const date = new Date("2026-12-25T12:00:00Z");
  assert.equal(formatEventDate(date), "Friday, 25 December 2026");
});

test("formatEventTime: renders in UK local time, accounting for BST", () => {
  const date = new Date("2026-08-15T18:45:00Z"); // 19:45 BST
  assert.equal(formatEventTime(date), "19:45");
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `command node --test src/lib/events.test.ts`

Expected: FAIL — the run errors while resolving the import, reporting something like `Cannot find module '.../src/lib/events.ts'` for every test in the file, because `src/lib/events.ts` doesn't exist yet.

- [ ] **Step 3: Implement the helper module**

Create `src/lib/events.ts`:

```ts
export interface EventDates {
  date: Date;
  endDate?: Date;
}

// Advertised event times are wall-clock UK time; formatting with an explicit
// timeZone keeps them correct for every visitor and the build machine,
// regardless of BST/GMT, matching NextRehearsal.astro's approach.
const UK_TIME_ZONE = "Europe/London";

export function isPastEvent(
  event: EventDates,
  now: Date = new Date(),
): boolean {
  const end = event.endDate ?? event.date;
  return end.valueOf() < now.valueOf();
}

export function compareByDateAsc(a: EventDates, b: EventDates): number {
  return a.date.valueOf() - b.date.valueOf();
}

export function compareByDateDesc(a: EventDates, b: EventDates): number {
  return b.date.valueOf() - a.date.valueOf();
}

export function formatEventDate(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: UK_TIME_ZONE,
  });
}

export function formatEventTime(date: Date): string {
  return date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: UK_TIME_ZONE,
  });
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `command node --test src/lib/events.test.ts`

Expected: PASS — output ends with `ℹ pass 7` and `ℹ fail 0`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/events.ts src/lib/events.test.ts
git commit -m "$(cat <<'EOF'
Add event date helper functions with unit tests

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: EventCard component + upcoming events page (`/events`)

**Files:**

- Create: `src/components/EventCard.astro`
- Create: `src/pages/events/index.astro`

**Interfaces:**

- Consumes: `isPastEvent`, `compareByDateAsc`, `formatEventDate`, `formatEventTime` from `src/lib/events.ts` (Task 3); the `events` collection (Task 1); the shared `.page-hero`, `.hero-gradient`, `.empty`, `.events-list` classes from `global.css` (Task 2).
- Produces: `EventCard.astro` default-exports an Astro component with `Props = { event: CollectionEntry<"events">; featured?: boolean }`, rendering one event as a `<a class="event-card card">` block. Used by this task's page and by Task 5 (`/events/past`).

- [ ] **Step 1: Create the EventCard component**

Create `src/components/EventCard.astro`:

```astro
---
import type { CollectionEntry } from "astro:content";
import { formatEventDate, formatEventTime } from "../lib/events";

interface Props {
  event: CollectionEntry<"events">;
  featured?: boolean;
}

const { event, featured = false } = Astro.props;
const { title, date, endDate, location, summary, ticketUrl, image } =
  event.data;
---

<a
  href={`/events/${event.slug}`}
  class:list={[
    "event-card",
    "card",
    { "event-card--featured": featured, "event-card--no-image": !image },
  ]}
>
  {image && <img class="event-image" src={image} alt="" />}
  <div class="event-body">
    {featured && <span class="event-badge">Featured</span>}
    <time class="event-date" datetime={date.toISOString()}>
      {formatEventDate(date)} · {formatEventTime(date)}
      {endDate && ` – ${formatEventTime(endDate)}`}
    </time>
    <h2>{title}</h2>
    <p class="event-location">{location}</p>
    <p class="event-summary">{summary}</p>
    {ticketUrl && <span class="event-ticket-link">Tickets &amp; info →</span>}
  </div>
</a>

<style>
  .event-card {
    display: grid;
    grid-template-columns: 280px 1fr;
    text-decoration: none;
    color: inherit;
  }

  .event-card.event-card--no-image {
    grid-template-columns: 1fr;
  }

  .event-card--featured {
    grid-template-columns: 360px 1fr;
    border: 2px solid var(--color-primary-light);
  }

  .event-card--featured.event-card--no-image {
    grid-template-columns: 1fr;
  }

  .event-image {
    height: 100%;
    min-height: 200px;
    object-fit: cover;
    width: 100%;
  }

  .event-body {
    padding: 2rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .event-badge {
    align-self: flex-start;
    background: var(--color-primary);
    color: #fff;
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    padding: 0.2em 0.7em;
    border-radius: 999px;
    margin-bottom: 0.25rem;
  }

  .event-date {
    font-size: 0.8rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--color-primary);
  }

  .event-body h2 {
    font-size: 1.375rem;
  }

  .event-location {
    color: var(--color-text-muted);
    font-size: 0.9rem;
    font-weight: 600;
  }

  .event-summary {
    color: var(--color-text-muted);
    font-size: 0.95rem;
  }

  .event-ticket-link {
    color: var(--color-primary);
    font-weight: 700;
    font-size: 0.9rem;
    margin-top: 0.5rem;
  }

  @media (max-width: 700px) {
    .event-card,
    .event-card--featured {
      grid-template-columns: 1fr;
    }
    .event-image {
      height: 200px;
    }
    .event-body {
      padding: 1.25rem;
    }
  }
</style>
```

- [ ] **Step 2: Create the upcoming events page**

Create `src/pages/events/index.astro`:

```astro
---
import Layout from "../../layouts/Layout.astro";
import EventCard from "../../components/EventCard.astro";
import { getCollection } from "astro:content";
import { isPastEvent, compareByDateAsc } from "../../lib/events";

const upcoming = (await getCollection("events"))
  .filter((event) => !isPastEvent(event.data))
  .sort((a, b) => compareByDateAsc(a.data, b.data));

const featured = upcoming.filter((event) => event.data.featured);
const rest = upcoming.filter((event) => !event.data.featured);
---

<Layout
  title="Events"
  description="Upcoming concerts, competitions, and community events from York City Harmonisers."
>
  <section class="page-hero hero-gradient">
    <div class="container">
      <p class="eyebrow">What's on</p>
      <h1>Upcoming events</h1>
      <p>
        Come and see us in action — concerts, competitions, and community
        events.
      </p>
    </div>
  </section>

  <section class="section">
    <div class="container">
      {upcoming.length === 0 ? (
        <p class="empty">No events scheduled — check back soon!</p>
      ) : (
        <div class="events-groups">
          {featured.length > 0 && (
            <ul class="events-list">
              {featured.map((event) => (
                <li>
                  <EventCard event={event} featured />
                </li>
              ))}
            </ul>
          )}
          {rest.length > 0 && (
            <ul class="events-list">
              {rest.map((event) => (
                <li>
                  <EventCard event={event} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p class="past-link">
        <a href="/events/past" class="btn btn-outline">
          Past events →
        </a>
      </p>
    </div>
  </section>
</Layout>

<style>
  .events-groups {
    display: flex;
    flex-direction: column;
    gap: 3rem;
  }

  .past-link {
    margin-top: 2.5rem;
  }
</style>
```

- [ ] **Step 3: Build and verify the rendered output**

Run: `command npm run build`

Expected: build succeeds and the "prerendering static routes" output includes `src/pages/events/index.astro` → `/events/index.html`.

Then run:

```bash
grep -q "Autumn Showcase Concert" dist/events/index.html && echo "OK: featured event present"
grep -q "Community Carol Sing-Along" dist/events/index.html && echo "OK: non-featured upcoming event present"
grep -q "event-card--featured" dist/events/index.html && echo "OK: featured styling applied"
grep -q "Harrogate Music Festival" dist/events/index.html && echo "BUG: past event leaked into upcoming page" || echo "OK: past event correctly excluded"
```

Expected output: three "OK" lines and the fourth "OK: past event correctly excluded" line (not the BUG line).

- [ ] **Step 4: Commit**

```bash
git add src/components/EventCard.astro src/pages/events/index.astro
git commit -m "$(cat <<'EOF'
Add EventCard component and upcoming events page

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Past events page (`/events/past`)

**Files:**

- Create: `src/pages/events/past.astro`

**Interfaces:**

- Consumes: `EventCard` (Task 4, `{ event, featured? }` props — note: intentionally never pass `featured` here, since featuring only matters for upcoming events per the design doc); `isPastEvent`, `compareByDateDesc` from `src/lib/events.ts` (Task 3); the shared `.page-hero`, `.hero-gradient`, `.back-link`, `.empty`, `.events-list` classes from `global.css` (Task 2).

- [ ] **Step 1: Create the past events page**

Create `src/pages/events/past.astro`:

```astro
---
import Layout from "../../layouts/Layout.astro";
import EventCard from "../../components/EventCard.astro";
import { getCollection } from "astro:content";
import { isPastEvent, compareByDateDesc } from "../../lib/events";

const past = (await getCollection("events"))
  .filter((event) => isPastEvent(event.data))
  .sort((a, b) => compareByDateDesc(a.data, b.data));
---

<Layout
  title="Past events"
  description="A look back at previous York City Harmonisers concerts, competitions, and events."
>
  <section class="page-hero hero-gradient">
    <div class="container">
      <a href="/events" class="back-link">
        ← Upcoming events
      </a>
      <p class="eyebrow">Looking back</p>
      <h1>Past events</h1>
      <p>A look back at where we've been and what we've been up to.</p>
    </div>
  </section>

  <section class="section">
    <div class="container">
      {past.length === 0 ? (
        <p class="empty">
          No past events yet — check back after our first event!
        </p>
      ) : (
        <ul class="events-list">
          {past.map((event) => (
            <li>
              <EventCard event={event} />
            </li>
          ))}
        </ul>
      )}
    </div>
  </section>
</Layout>
```

No `<style>` block is needed — every class this page uses (`page-hero`, `hero-gradient`, `back-link`, `empty`, `events-list`) comes from `global.css` (Task 2).

- [ ] **Step 2: Build and verify the rendered output**

Run: `command npm run build`

Expected: "prerendering static routes" includes `src/pages/events/past.astro` → `/events/past/index.html`.

Then run:

```bash
grep -q "Harrogate Music Festival" dist/events/past/index.html && echo "OK: past event listed"
grep -q "Autumn Showcase Concert" dist/events/past/index.html && echo "BUG: upcoming event leaked into past page" || echo "OK: featured upcoming excluded"
grep -q "Community Carol Sing-Along" dist/events/past/index.html && echo "BUG: upcoming event leaked into past page" || echo "OK: non-featured upcoming excluded"
```

Expected output: "OK: past event listed", "OK: featured upcoming excluded", "OK: non-featured upcoming excluded".

- [ ] **Step 3: Commit**

```bash
git add src/pages/events/past.astro
git commit -m "$(cat <<'EOF'
Add past events page

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Event detail page (`/events/[slug]`)

**Files:**

- Create: `src/pages/events/[slug].astro`

**Interfaces:**

- Consumes: `isPastEvent`, `formatEventDate`, `formatEventTime` from `src/lib/events.ts` (Task 3); the `events` collection (Task 1); the shared `.hero-gradient`, `.detail-hero`, `.detail-date`, `.back-link`, `.cover-image`, `.prose`, `.section--accent` classes from `global.css` (Task 2). Mirrors `src/pages/news/[slug].astro`'s structure (`getStaticPaths`, `getEntry`, `.render()`).

- [ ] **Step 1: Create the event detail page**

Create `src/pages/events/[slug].astro`:

```astro
---
import Layout from "../../layouts/Layout.astro";
import { getCollection, getEntry } from "astro:content";
import {
  isPastEvent,
  formatEventDate,
  formatEventTime,
} from "../../lib/events";

export async function getStaticPaths() {
  const events = await getCollection("events");
  return events.map((event) => ({
    params: { slug: event.slug },
  }));
}

const { slug } = Astro.params;
const event = await getEntry("events", slug);

if (!event) {
  return Astro.redirect("/events");
}

const { Content } = await event.render();
const { title, date, endDate, location, summary, ticketUrl, image } =
  event.data;
const isPast = isPastEvent(event.data);
---

<Layout title={title} description={summary}>
  <section class="event-hero hero-gradient detail-hero">
    <div class="container">
      <a href="/events" class="back-link">
        ← All events
      </a>
      {isPast && <span class="past-badge">Past event</span>}
      <time class="event-date detail-date" datetime={date.toISOString()}>
        {formatEventDate(date)} · {formatEventTime(date)}
        {endDate && ` – ${formatEventTime(endDate)}`}
      </time>
      <h1>{title}</h1>
      <p class="event-location">{location}</p>
      <p class="event-summary">{summary}</p>
      {ticketUrl && !isPast && (
        <a
          href={ticketUrl}
          class="btn btn-white"
          target="_blank"
          rel="noopener noreferrer"
        >
          Tickets &amp; RSVP →
        </a>
      )}
    </div>
  </section>

  {image && <img class="cover-image" src={image} alt="" />}

  <article class="section">
    <div class="container prose">
      <Content />
    </div>
  </article>

  <section class="more-events section--accent section">
    <div class="container">
      <a href="/events" class="btn btn-primary">
        ← Back to all events
      </a>
    </div>
  </section>
</Layout>

<style>
  .past-badge {
    display: inline-block;
    background: rgba(255, 255, 255, 0.15);
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    padding: 0.2em 0.7em;
    border-radius: 999px;
    margin-bottom: 0.75rem;
  }

  .event-location {
    font-weight: 600;
    opacity: 0.9;
    margin-bottom: 0.25rem;
  }

  .event-summary {
    font-size: 1.1rem;
    opacity: 0.85;
    max-width: 60ch;
    margin-bottom: 1.25rem;
  }
</style>
```

- [ ] **Step 2: Build and verify the rendered output**

Run: `command npm run build`

Expected: "prerendering static routes" includes three new routes under `src/pages/events/[slug].astro`, one per sample event (e.g. `/events/autumn-showcase-concert-2026/index.html`).

Then run:

```bash
grep -q "Autumn Showcase Concert" dist/events/autumn-showcase-concert-2026/index.html && echo "OK: title rendered"
grep -q "eventbrite" dist/events/autumn-showcase-concert-2026/index.html && echo "OK: upcoming event shows ticket link"
grep -q "Tickets &amp; RSVP" dist/events/community-carol-sing-along-2026/index.html && echo "BUG: ticket button shown with no ticketUrl" || echo "OK: no ticket button when ticketUrl is absent"
grep -q "Past event" dist/events/harrogate-music-festival-prelims-2026/index.html && echo "OK: past badge shown"
grep -q "Tickets &amp; RSVP" dist/events/harrogate-music-festival-prelims-2026/index.html && echo "BUG: ticket button shown for a past event" || echo "OK: no ticket button for a past event"
```

Expected output: all five lines start with "OK:".

- [ ] **Step 3: Commit**

```bash
git add "src/pages/events/[slug].astro"
git commit -m "$(cat <<'EOF'
Add event detail page

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 7: Homepage featured-event highlight

**Files:**

- Create: `src/components/FeaturedEvent.astro`
- Modify: `src/styles/global.css`
- Modify: `src/pages/index.astro`

**Interfaces:**

- Consumes: `isPastEvent`, `compareByDateAsc`, `formatEventDate`, `formatEventTime` from `src/lib/events.ts` (Task 3); the `events` collection (Task 1).
- Produces: `FeaturedEvent.astro` — a no-props Astro component (mirrors `NextRehearsal.astro`'s self-contained style) that renders nothing when there is no upcoming event with `featured: true`, otherwise renders a full `<section class="section featured-event-section">` for the single soonest such event.

- [ ] **Step 1: Promote `.btn-outline-white` to the shared stylesheet**

`src/pages/index.astro` currently defines `.btn-outline-white` in its own scoped `<style>` block, but `FeaturedEvent.astro` (a separate component) will need the same class. Move it to the shared stylesheet so both can use it. (This is unrelated to the Task 2 page-chrome classes — `.btn-outline-white` is a button variant, not hero/chrome CSS.)

In `src/styles/global.css`, add this immediately after the existing `.btn-white:hover` rule (in the "── Buttons ──" section):

```css
.btn-outline-white {
  background-color: transparent;
  color: #fff;
  border: 2px solid rgba(255, 255, 255, 0.6);
}

.btn-outline-white:hover {
  border-color: #fff;
  background-color: rgba(255, 255, 255, 0.1);
}
```

In `src/pages/index.astro`, delete this now-redundant block from its `<style>` section:

```css
.btn-outline-white {
  display: inline-block;
  padding: 0.75rem 1.75rem;
  border-radius: var(--radius-lg);
  font-weight: 700;
  font-size: 1rem;
  background: transparent;
  color: #fff;
  border: 2px solid rgba(255, 255, 255, 0.6);
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.btn-outline-white:hover {
  border-color: #fff;
  background-color: rgba(255, 255, 255, 0.1);
}
```

(The `<a href="/about" class="btn btn-outline-white">Learn more</a>` markup in `index.astro`'s hero is unchanged — it already combines `.btn` with `.btn-outline-white`, so it keeps working once `.btn-outline-white` is global.)

- [ ] **Step 2: Create the FeaturedEvent component**

Create `src/components/FeaturedEvent.astro`:

```astro
---
import { getCollection } from "astro:content";
import {
  isPastEvent,
  compareByDateAsc,
  formatEventDate,
  formatEventTime,
} from "../lib/events";

const nextFeatured = (await getCollection("events"))
  .filter((event) => event.data.featured && !isPastEvent(event.data))
  .sort((a, b) => compareByDateAsc(a.data, b.data))[0];
---

{nextFeatured && (
  <section class="section featured-event-section">
    <div class="container">
      <div class="featured-event card">
        <div class="featured-event-body">
          <p class="featured-event-label">Featured event</p>
          <h2>{nextFeatured.data.title}</h2>
          <p class="featured-event-meta">
            <time datetime={nextFeatured.data.date.toISOString()}>
              {formatEventDate(nextFeatured.data.date)} ·{" "}
              {formatEventTime(nextFeatured.data.date)}
            </time>
            <span class="featured-event-sep" aria-hidden="true">
              ·
            </span>
            <span>{nextFeatured.data.location}</span>
          </p>
          <p class="featured-event-summary">{nextFeatured.data.summary}</p>
          <div class="featured-event-actions">
            <a
              href={`/events/${nextFeatured.slug}`}
              class="btn btn-outline-white"
            >
              Details
            </a>
            {nextFeatured.data.ticketUrl && (
              <a
                href={nextFeatured.data.ticketUrl}
                class="btn btn-white"
                target="_blank"
                rel="noopener noreferrer"
              >
                Get tickets →
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  </section>
)}

<style>
  .featured-event-section {
    padding-block: 3rem 0;
  }

  .featured-event {
    background: linear-gradient(
      135deg,
      var(--color-primary) 0%,
      var(--color-primary-light) 100%
    );
    color: #fff;
    padding: 2rem 2.5rem;
    border: none;
  }

  .featured-event-label {
    text-transform: uppercase;
    letter-spacing: 0.1em;
    font-size: 0.75rem;
    font-weight: 700;
    opacity: 0.75;
    margin-bottom: 0.5rem;
    max-width: none;
  }

  .featured-event h2 {
    color: #fff;
    margin-bottom: 0.5rem;
  }

  .featured-event-meta {
    opacity: 0.85;
    font-size: 0.95rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-bottom: 0.75rem;
    max-width: none;
  }

  .featured-event-sep {
    opacity: 0.5;
  }

  .featured-event-summary {
    opacity: 0.9;
    margin-bottom: 1.25rem;
    max-width: 60ch;
  }

  .featured-event-actions {
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
  }
</style>
```

Note: this component's `background: linear-gradient(...)` duplicates the same gradient values as the shared `.hero-gradient` class. This is intentional, not a regression to fix — `.hero-gradient` is designed for page-hero/detail-hero banners (full-bleed sections), while `.featured-event` is a `.card` (bordered, radiused, shadowed) that happens to use the same brand gradient as its background. Applying `.hero-gradient` here would fight the `.card` border/shadow styling. Keep it a local rule.

- [ ] **Step 3: Add the component to the homepage**

In `src/pages/index.astro`, add the import alongside the existing `NextRehearsal` import:

```astro
import NextRehearsal from "../components/NextRehearsal.astro"; import
FeaturedEvent from "../components/FeaturedEvent.astro"; import Layout from
"../layouts/Layout.astro";
```

Then insert `<FeaturedEvent />` directly after the closing `</section>` of the `<!-- ── Hero ── -->` section and before the `<!-- ── Gallery ── -->` section comment, i.e. immediately after this line:

```astro

```

becomes:

```astro

```

- [ ] **Step 4: Build and verify the rendered output**

Run: `command npm run build`

Then run:

```bash
grep -q "Featured event" dist/index.html && echo "OK: featured section rendered"
grep -q "Autumn Showcase Concert" dist/index.html && echo "OK: correct next featured event shown"
grep -q "Harrogate Music Festival" dist/index.html && echo "BUG: past featured event shown on homepage" || echo "OK: past featured event correctly excluded"
```

Expected output: "OK: featured section rendered", "OK: correct next featured event shown", "OK: past featured event correctly excluded".

- [ ] **Step 5: Commit**

```bash
git add src/components/FeaturedEvent.astro src/styles/global.css src/pages/index.astro
git commit -m "$(cat <<'EOF'
Highlight the next featured event on the homepage

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 8: Add "Events" to the site navigation

**Files:**

- Modify: `src/components/Header.astro`

- [ ] **Step 1: Add the nav link**

In `src/components/Header.astro`, change:

```ts
const navLinks = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/news", label: "News" },
  { href: "/join", label: "Sing with us!" },
];
```

to:

```ts
const navLinks = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/events", label: "Events" },
  { href: "/news", label: "News" },
  { href: "/join", label: "Sing with us!" },
];
```

No other changes are needed — the existing `isActive` check (`currentPath.startsWith(link.href)`) already highlights "Events" correctly on `/events`, `/events/past`, and any `/events/[slug]` page.

- [ ] **Step 2: Build and verify**

Run: `command npm run build`

Then run:

```bash
grep -q 'href="/events"' dist/index.html && echo "OK: nav link present on homepage"
grep -Eq '<a href="/events"[^>]*>[[:space:]]*Events[[:space:]]*</a>' dist/index.html && echo "OK: nav link label present"
```

Expected output: both lines start with "OK:".

- [ ] **Step 3: Commit**

```bash
git add src/components/Header.astro
git commit -m "$(cat <<'EOF'
Add Events to the main site navigation

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 9: End-to-end manual verification in a browser

**Files:** none (verification only).

- [ ] **Step 1: Start the dev server**

Use the preview tool to start the `dev` script from `.claude/launch.json` (create it first if it doesn't exist, pointing `runtimeExecutable` at `npm`, `runtimeArgs` at `["run", "dev"]`, matching the `dev` script in `package.json`).

- [ ] **Step 2: Check `/news` and `/news/weve-moved-may-2026` for regressions**

Navigate to `/news`, then to `/news/weve-moved-may-2026`. Confirm both look exactly as they did before Task 2's refactor: purple gradient hero, back-link, dates, cover image, and rendered body content all present and styled correctly. This is the regression check for the shared-styles extraction.

- [ ] **Step 3: Check `/events`**

Navigate to `/events`. Confirm:

- "Autumn Showcase Concert" appears as a larger card with a "Featured" badge, at the top.
- "Community Carol Sing-Along" appears below it as a normal card, with no ticket-link text (since it has no `ticketUrl`).
- "Harrogate Music Festival — Prelims" does **not** appear anywhere on this page.
- A "Past events →" link is visible and points to `/events/past`.

- [ ] **Step 4: Check `/events/past`**

Navigate to `/events/past`. Confirm:

- "Harrogate Music Festival — Prelims" appears.
- Neither upcoming event appears.
- The card has no "Featured" badge even though `featured: true` in its frontmatter (featuring is upcoming-only per the design).

- [ ] **Step 5: Check event detail pages**

Navigate to `/events/autumn-showcase-concert-2026`. Confirm the hero shows the formatted date/time range, location, and a working "Tickets & RSVP →" button, and the markdown body renders below (heading + link).

Navigate to `/events/harrogate-music-festival-prelims-2026`. Confirm it shows a "Past event" badge and **no** ticket button, even though `ticketUrl` is set in its frontmatter.

- [ ] **Step 6: Check the homepage and nav**

Navigate to `/`. Confirm the "Featured event" section appears below the hero, showing "Autumn Showcase Concert" with working "Details" and "Get tickets →" buttons. Confirm the header nav shows Home, About, Events, News, "Sing with us!" in that order, and that "Events" is highlighted when on any `/events*` page.

- [ ] **Step 7: Check responsive layout**

Resize the preview to the "mobile" preset and re-check `/events` and the homepage featured-event section — cards and buttons should stack in a single column with no horizontal overflow.

No commit for this task — it's verification only. If any check fails, fix the relevant task's files and re-run `command npm run build` before re-checking.
