# Site redesign — design

## Summary

Redesign every page of the York City Harmonisers site using the
`design-taste-frontend` skill (tasteskill 2.5), keeping the Astro stack,
content collections, routes and date logic unchanged. The goal is a site that
looks made for this choir rather than from a template: the choir's own
photographs and logo lead, one calm system carries every page, and the main
action (arrange a free trial rehearsal) is on every screen.

Status: **agreed 2026-12-18.** Decisions at the end.

## What is wrong now

- **Brand mismatch.** The site is built on a violet gradient (`#3c338e` to
  `#5549b8`), Quicksand headings and DM Sans body. None of that comes from the
  choir: the logo is a white rounded wordmark with sky-blue dots, and the choir
  performs in navy. The skill also forbids violet as a page colour.
- **Template furniture.** Gradient page heroes on every page, emoji icons
  (📅 📍 🎵), a "stats" column ("2024 / Mixed / Free"), captions under every
  photograph, cards that lift on everything, three different section
  backgrounds.
- **Photographs are small.** Four good photographs exist; the homepage shows
  the best one at 380px tall beside text and hides it below 900px.
- **Accessibility gaps.** Content images without `alt` (gallery, story image,
  logo), `aria-hidden` on meaningful photos, no skip link, menu button label
  does not change with state.
- **Head tags.** No `og:` share tags, no `theme-color`.
- **Duplicated CSS.** `.page-hero` and `.section--accent` are redefined inside
  `about.astro` and `join.astro` instead of using `global.css`.

## Kind and main action

The skill decides the design by kind of business. A choir is a **place**
(people come to it: fortnightly rehearsals at Clifton Moor Church) that also
performs. So: photographs, flat colour and type carry the page; no shader
effects, gradients, glass, loops or SaaS-style cards.

- **Main action:** "Book a free trial" → `/join`. In the nav button, the hero
  and the closing section of each page; nowhere else.
- **Photograph count:** 4 of the choir's own (group-photo, harrogate2025,
  yccf2025, nick). Under 8 means the skill's **short page** rules for the
  homepage: hero, one combined section, closing footer.

## Look

- **Palette from the choir's own colours** (via `start.mjs brand`, not a dealt
  palette):
  - ink: deep navy, from the concert dress (about `#14213d`)
  - accent: the logo's sky blue (`#4aa3df`), darkened until white text on it
    passes 4.5:1 for buttons
  - ground: warm off-white; one surface tint; one navy brand band (the close)
  - Violet is removed everywhere.
- **Type:** one dealt pairing from the skill. The logo is a rounded geometric
  face, so the display face should sit well beside it; body text a plain sans.
  Loaded from Google Fonts as now, or self-hosted if the pairing allows.
- **Corners:** square photographs (place rule); small radius on buttons.
- **Logo:** `full-logo.png` (white) used on navy in the hero/nav and the
  footer; `favicon.svg` mark as now.

## Pages

| Page                | New structure                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home                | Full-screen photo hero (yccf2025 on stage): h1 naming what and where ("A cappella choir in York"), one hard fact (rehearsals every other Tuesday, free trial), one button. Section 2: next rehearsal (`NextRehearsal`) + where (Clifton Moor Church, Rivelin Way) + featured event + latest news, as open type, not cards, with the Harrogate photograph. Close: navy band, "Book a free trial", footer. One dealt photo-led moment (likely `picture-develops` on the Harrogate photo). |
| About               | Story beside group-photo; rehearsals (time, place, map); Musical Director with Nick's photo; repertoire as a ruled list instead of white tiles.                                                                                                                                                                                                                                                                                                                                         |
| Join                | What to expect, rehearsal details with `NextRehearsal`, email as the main action. No gradient card.                                                                                                                                                                                                                                                                                                                                                                                     |
| Events, Past events | Shared page hero in the new system; `EventCard` restyled as ruled rows with date set large, cover image when present.                                                                                                                                                                                                                                                                                                                                                                   |
| Event, News post    | Detail hero in the new system; `.prose` restyled.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| News                | List as ruled rows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Header, Footer      | Header: logo, four words, one button; full-screen menu on mobile, `aria-expanded` and label kept in sync. Footer: address (street and district), email, socials, one line of credits if any.                                                                                                                                                                                                                                                                                            |

## Implementation approach

- Port the skill's tokens and needed classes into `src/styles/global.css`
  (replacing the current tokens) rather than copying the 37 MB kit. Copy only
  the small runtime pieces the skill requires as plain files into
  `public/assets/` (`system.js`, the motion layer, and the one moment's files).
- Keep the shared class names AGENTS.md lists (`.container`, `.section`,
  `.btn-*`, `.card`, `.page-hero`, `.prose`, …) so content and components keep
  working; rename only where a class has no place in the new system, and update
  AGENTS.md in the same change.
- Remove page-level duplicates of `.page-hero` / `.section--accent`.
- No change to `src/lib/`, content schemas, routes, `astro.config.mjs` or
  `wrangler.jsonc`. No new npm dependencies.
- Add `alt` text, skip link, `og:` tags and `theme-color` in `Layout.astro`.
- Verify with the skill's checker and gate against the built `dist/` pages
  (`--root dist`), plus `npm run format`, `check`, `test`, `build`.

## Deviations from the skill (proposed)

The skill is written for one-page builds of a business; this is a multi-page
community choir site. Proposed exceptions, to be waived with reasons:

1. **No stock stand-in photographs.** The skill fills photo gaps with stock
   images. Pictures of other choirs on this site would misrepresent the choir,
   so only the choir's four photographs are used; the report will list shots
   worth taking (rehearsal close-ups, the venue, concerts) to grow the pages.
2. **Real email, not `.example`.** `hello@yorkcityharmonisers.com` is the
   choir's real address and stays.
3. **Postcode removed** from the About page (skill rule 9: street and district
   only). The Google Maps embed stays.
4. **Captions removed** from photographs (skill rule 1). The context they gave
   ("Harrogate Music Festival 2025 — Winners!") moves into the copy beside the
   picture.

## Decisions (agreed 2026-12-18)

1. Violet replaced by navy + the logo's sky blue.
2. The choir's own four photographs only; no stock stand-ins.
3. One branch, one pull request.

## As built

- Type: Rethink Sans (dealt). Palette from `start.mjs brand`, then the action
  colour set to the navy ink so the main button looks the same on the page and
  on the blue brand band (the logo blue failed 3:1 as a focus ring).
- The round mark in `favicon.svg` is violet; as the choir's own logo it keeps
  its colours. Nothing else on the site is violet.
- The Google Maps embed on About is replaced by a "Get directions" link to an
  OpenStreetMap search (the skill allows no map iframe).
- The hero is exactly the first screen, its photograph growing to fill what
  the words leave. Every other section and the footer take their content's
  height with a fixed 128px between sections (a departure from the skill's
  one-section-per-screen rule, which left 300 to 600px of empty page under
  short sections). The override is "Section heights" in `global.css`.
- `photo-chapters` was dealt first and re-dealt (`--exclude`) because the home
  page is the skill's short page; `picture-develops` runs on the home section's
  photograph.
