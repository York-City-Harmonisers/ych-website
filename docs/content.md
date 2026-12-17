# Editing site content

Events and news posts are Markdown files in `src/content/`. Each file becomes a page; its filename (without `.md`) becomes the URL slug. The fields allowed at the top of each file (the "frontmatter") are defined in `src/content.config.ts`. If a field is missing or has the wrong type, `npm run build` fails and names the file.

## Events

Create `src/content/events/<slug>.md`, for example `src/content/events/spring-concert-2027.md` → `/events/spring-concert-2027`.

```markdown
---
title: "Spring Concert"
date: 2027-04-17T19:30:00+01:00
endDate: 2027-04-17T22:00:00+01:00
location: "Venue name, Street, York YO1 1AA"
summary: "One or two sentences shown on event cards and the homepage."
ticketUrl: "https://www.example.com/tickets"
image: "/spring-concert.jpg"
featured: true
---

The full description, in Markdown. Shown on the event's own page.
```

| Field       | Required | Notes                                                                                    |
| ----------- | -------- | ---------------------------------------------------------------------------------------- |
| `title`     | Yes      |                                                                                          |
| `date`      | Yes      | Start date and time. See "Dates and times" below.                                        |
| `endDate`   | No       | If set, the event counts as upcoming until this time has passed.                         |
| `location`  | Yes      | Free text.                                                                               |
| `summary`   | Yes      | Short; used on cards and the homepage.                                                   |
| `ticketUrl` | No       | Must be a full URL. Adds a tickets link while upcoming.                                  |
| `image`     | No       | A path to a file in `public/`, e.g. `/photo.jpg`.                                        |
| `featured`  | No       | Defaults to `false`. The soonest upcoming featured event is highlighted on the homepage. |

Events are split into `/events` (upcoming) and `/events/past` automatically; the site rebuilds every night at midnight, so a finished event moves to "Past" overnight. Never delete an old event just because it has happened.

## News posts

Create `src/content/news/<slug>.md`:

```markdown
---
title: "We've moved!"
date: 2026-06-16
summary: "One sentence shown in the news list and on the homepage."
image: "/optional-image.jpg"
---

The post body, in Markdown.
```

The three most recent posts appear on the homepage.

## Cancelled rehearsals

The "Next rehearsal" card on the site works out the next fortnightly Tuesday automatically. To skip a night (for example over Christmas), add its date to `CANCELLED_REHEARSALS` in `src/lib/rehearsals.ts`, as `"YYYY-MM-DD"`:

```ts
export const CANCELLED_REHEARSALS: readonly string[] = [
  "2026-12-22", // Christmas break
];
```

The card then shows the following rehearsal instead. Past dates can stay in the list.

## Dates and times

All times on the site are shown in UK time (`Europe/London`), whoever is viewing it. Write times with the UK offset that applies **on that date**:

- British Summer Time (late March to late October): `+01:00`, e.g. `2026-07-26T19:30:00+01:00`
- GMT (the rest of the year): `+00:00`, e.g. `2026-12-11T19:00:00+00:00`

Getting the offset wrong shows the event an hour out.

## Images

Put image files in `public/` and refer to them with a leading slash (`/my-photo.jpg`). Resize and compress photos before adding them: around 2000px on the longest side and under 500 KB is plenty for this site.

## Checking your change

Run `npm run dev` and open the page, or run `npm run build` to check that every content file is valid. Remember the site is static: whether an event is "upcoming" is decided when the site is built, which happens on every merge to `main` and every night at midnight.
