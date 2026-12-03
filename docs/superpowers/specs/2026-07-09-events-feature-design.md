# Events feature — design

## Summary

Add an Events feature to the York City Harmonisers website, following the
existing `news` content-collection pattern. Events have a title, date/time,
location, description, and an optional ticket/RSVP link. Events can be
marked as "featured" to highlight particularly important ones (e.g. a major
concert or competition).

## Content model

New Astro content collection `events`, defined in `src/content/config.ts`
alongside the existing `news` collection. Markdown files live in
`src/content/events/*.md`.

Schema:

| Field       | Type             | Required            | Notes                                             |
| ----------- | ---------------- | ------------------- | ------------------------------------------------- |
| `title`     | `string`         | yes                 | Event name                                        |
| `date`      | `date` (coerced) | yes                 | Start date/time                                   |
| `endDate`   | `date` (coerced) | no                  | End date/time, for showing a time range           |
| `location`  | `string`         | yes                 | Venue name/address, plain text                    |
| `summary`   | `string`         | yes                 | Short blurb for cards/previews                    |
| `ticketUrl` | `string` (URL)   | no                  | Ticket/RSVP link. Omitted for free/drop-in events |
| `image`     | `string`         | no                  | Optional cover image path                         |
| `featured`  | `boolean`        | no, default `false` | Marks an event as highlighted                     |

The markdown body is the full rich-text content for the event's own page
(directions, set list, sponsor info, etc.) — mirrors how `news` posts work.

### Past vs. upcoming

Whether an event is "past" is derived at render time, not stored as data:
an event is past if `endDate` (when present, else `date`) is earlier than
the current time. No manual flag is needed.

## Pages

### `/events` — Upcoming events

- Lists all events where the derived "past" check is false, soonest first.
- Any `featured` events render as larger, visually distinct cards at the
  top of the page.
- Remaining (non-featured) upcoming events render below in the same
  list/grid style used by `/news`.
- Empty state ("No events scheduled — check back soon!") if there are no
  upcoming events.

### `/events/past` — Past events

- Flat, reverse-chronological list of events where the derived "past"
  check is true.
- Same visual style as `/news` (card list, no featured distinction —
  featuring only matters for what's upcoming).
- Empty state if there are no past events yet.

### `/events/[slug]` — Event detail

- Mirrors `/news/[slug]`: hero section with title, formatted date/time
  (and end time if present), location, and a ticket/RSVP button (only if
  `ticketUrl` is set).
- Renders the markdown body below the hero.
- Back-link to `/events`.
- If the event is in the past, the hero notes this (e.g. a "Past event"
  badge) instead of showing a ticket button.

## Homepage integration

A new "Featured event" section, placed near the top of the homepage with
similar prominence to the existing `NextRehearsal` component. It shows the
single next upcoming event where `featured` is true (soonest such event if
more than one) — title, formatted date, location, and a ticket/RSVP button
if present. The section is omitted entirely if no upcoming featured event
exists. It links through to the event's `/events/[slug]` page.

## Navigation

`Header.astro`'s `navLinks` gains an "Events" entry between "About" and
"News":

Home, About, Events, News, Sing with us!

## Styling

Reuse existing global classes (`.card`, `.section`, `.btn`, `.container`,
etc.) and closely mirror the structure/CSS of `src/pages/news/index.astro`
and `src/pages/news/[slug].astro`, so the new pages feel consistent with
the rest of the site. Featured event cards get their own distinct style
(larger, more prominent — e.g. an accent border or background) but stay
within the existing visual language (colors, radii, shadows from
`global.css`).

## Out of scope

- Recurring events (the existing `NextRehearsal` component already covers
  the fortnightly rehearsal schedule).
- Event registration/RSVP handling on-site — `ticketUrl` always links out
  to an external service.
- Categories/tags, pricing fields, or multi-session events.
