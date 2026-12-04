# Website audit — York City Harmonisers

Phase 1 of the design-taste-frontend (tasteskill 2.5.1) review. No code was changed. Audited 3 December 2026 against the built site.

## How it was checked

- **Stack:** Astro 7 static build, TypeScript, plain CSS (`src/styles/global.css` plus scoped component styles), deployed to Cloudflare Workers. Run locally with `npm ci` and `npm run dev` (localhost:4321), or `npm run build` and serve `dist/client/`.
  - The worktree's `node_modules` was stale (Astro 5 installed, `package.json` asks for 7), so `npm run build` failed with `session: Expected type "object"`. `npm ci` fixed it. If anyone else hits this, reinstall.
- **Pages (11 built):** `/`, `/about`, `/join`, `/events`, `/events/past`, 4 event pages, `/news`, 1 news post. I audited one event page (`christmas-show-2026`) and one news post as stand-ins for their templates.
- **Browser pass:** full-page captures in headless Chrome at 1440×900 (desktop), 768×1024 (tablet) and 390×844 (mobile), using the skill's `shoot.mjs`.
- **Checker:** `consistency.mjs` on all 8 page types at 1440, 1024, 820, 768 and 390.

### Page kind: `place`

The skill's kinds are software, gaming, tech, product, service and place. I chose **place** because the site's first job is to get new singers to one fixed venue on a fixed schedule (Clifton Moor Church, every other Tuesday, free trial). That is the same thing a local yoga or pottery studio asks of its visitors, and the skill lists those as places. **Service** ("people are hired") fits the booker audience, but bookings are a secondary job, and the site has no services, prices or booking form to build a service page around. Choosing place means the checker expects photographs to lead, flat colours (no gradients or effects), a visit block (where and when) near the top, and one clear main action. I passed `--primary "Book a free trial rehearsal"` and `--category "barbershop chorus"`.

### Checker totals (FAIL / WARN, all widths)

| Page         | FAIL | WARN |
| ------------ | ---: | ---: |
| Home         |  163 |   43 |
| About        |  144 |   26 |
| Join         |  107 |   23 |
| Events       |  118 |   22 |
| Past events  |  114 |   25 |
| Event detail |  121 |   23 |
| News         |  101 |   22 |
| News post    |  126 |   21 |

Most of these come from a few repeated rules. Most of the total is three layout rules from the skill (`container-edges`, `section-height`, `one-section`/`hero-screen`), and they count again at every width. **Several FAILs are the skill's house style, not real faults on this site.** I list them separately at the end of the audit, with what I'd waive and why.

---

## FAIL — fix these

### Joining and contact

1. **Bookers have no route to the choir.** No page, heading or line says the choir can be booked for events, and there is no Contact link in the header. The only contact details are the email on `/join` (framed only as "arrange your free trial") and the email in the footer. A booker has to guess that the singers' email also takes bookings.
2. **The main call to action is unclear.** "Sing with us!", "Learn more", "Meet the team →", "Get in touch" and "Details" all appear on the home page. The home page's closing button says "Get in touch" but goes to `/join`. Nothing says what you actually do ("email us to book a free trial rehearsal"). [checker: `copy-buttons`, `same-action`, `cta` — the `/join`, `/about`, `/news` and `/events` heroes have no button, and the last section before the footer has no button.]
3. **On mobile, the home hero has no photograph.** `.hero-image { display: none }` below 900px. Phone visitors, probably most visitors, see a purple box of text and no singers until the third screen.

### Accessibility

4. **Images with no `alt`:** gallery images ×3, `group-photo.jpg` on About, and the header logo image (the link has an `aria-label`, but the `<img>` itself has no `alt=""`). `nick.jpg` uses `aria-hidden` instead of meaningful alt text. Event and news cover images use `alt=""`, which is acceptable only if they're decorative. [`img-alt`]
5. **Keyboard focus can't be seen.** There's no `:focus-visible` style anywhere. On purple grounds the default ring disappears: "Meet the team →" (home) and the footer links fail outright, and nav links show a 1.71:1 change where 3:1 is needed. [`focus-visible` on every page]
6. **No skip link.** Keyboard users tab through the whole header on every page. [`skip-link`]
7. **Text contrast is below target.** The footer copyright line (`#9f9bc8` on `#3c338e`) is 3.89:1, under 4.5:1. Muted body text (`#5c5c7a` on `#f0edff`) is 5.59:1: it passes WCAG AA but not the skill's 7:1 target for body text. Text set with `opacity: 0.7–0.85` on the purple heroes and footer is the same problem. [`text-contrast`]
8. **The Google Maps `<iframe>` on About has no `title`,** and it loads Google's third-party scripts and cookies on page view. [also `coordinates`]
9. **Several links and controls are too small to tap on phones.** Footer nav and social icons are about 20–27px high, and back-links and "Tickets & info" are about 18–23px, against the 44px target. [`tap-size` WARN ×9–11 per page, at 390px]

### Responsiveness

10. **The home page scrolls sideways at 320px.** The "2024 / Mixed / Free" stats row is 16px wider than the screen, and "TRIAL REHEARSAL" wraps awkwardly at 390px. [`off-viewport`]
11. **At 768px the desktop nav is still showing** (the hamburger only appears below 700px). Five items plus the logo just fit. Any longer label will wrap.

### Visual system

12. **Five different button styles on the home page.** The pill in the nav, round white, round white outline, round purple outline and round purple fill. "Sing with us!" appears twice in different styles. [`button-styles`, `same-action`]
13. **Things that look clickable but aren't.** Every `.card` lifts on hover, including the gallery figures, the director card and the info blocks on Join, none of which are links.
14. **Fonts are loaded twice and partly unused.** `global.css` makes two `@import`s from Google Fonts, the second of which loads PT Serif (never used) and the full DM Sans variable range. The imports block rendering. The heading font (Quicksand) is a rounded display face that reads as playful and generic, and it pairs weakly with DM Sans at small sizes (the uppercase labels).
15. **The home stat numbers are bigger than the section headings.** "2024", "Mixed" and "Free" are 32px, larger than the 24–29px h2s around them. "Mixed / Voices" tells a reader nothing. [`heading-scale`]

### Copy (checker FAILs; any change needs your approval)

16. **The h1 doesn't say what the choir is.** "Singing together in York since 2024" doesn't say barbershop chorus or choir. Only the small eyebrow and body text do. [`copy-headline`] The same goes for the page heroes: "Our story", "Sing with us!", "Upcoming events".
17. **Vague headings:** "Recent highlights" and "Ready to join us?" name nothing. [`copy-headings`]
18. **Gallery captions.** The skill bans captions under photographs (`visual-caption`), but "Harrogate Music Festival 2025 — Winners!" is the **only evidence on the site for "award-winning"**. That fact has to move into body copy or a heading, not disappear.

---

## WARN — should fix

19. **Purple everywhere.** Every hero, the featured event, the about band, the contact card and the footer use the same purple gradient or fill. Nothing is clearly more important than anything else, and pages run purple hero → white → lilac → white → purple footer. Gradients and violet are also on the skill's "never" list for a place page; your brand colour stays, but see the decision under Proposed changes.
20. **Page heroes on inner pages are interchangeable:** eyebrow, h1 and one line on the same gradient for About, Join, Events and News. None has a photograph.
21. **The home page is long and sparse.** Latest news is one card in a three-column grid (77% empty), and the join section is a centred narrow column (66% empty). [`empty-area`, `row-gap`]
22. **About uses emoji as icons** (📅 📍 🎵). They render differently on each platform and screen readers read them out.
23. **The rehearsal card shows a stray "·".** The separator after the time is visible when the venue wraps (see the home and Join screenshots: "19:45 – 21:45 ·").
24. **The Join page repeats itself:** "Every two weeks, Tuesday 19:45–21:45" appears directly above the NextRehearsal card, which says the same.
25. **The footer nav leaves out Events,** although it's in the header.
26. **There are no share or social tags:** no `og:title`, `og:description`, `og:image`, `twitter:card` or `theme-color`. A link shared on WhatsApp or Facebook shows no picture. [`share-meta`]
27. **Photographs aren't resized.** `harrogate2025.jpg` (1995px, 274 KB) and `group-photo.jpg` (1598px, 220 KB) are shown in a 340px frame on phones, with no `srcset` or Astro `<Image>`. [`photo-weight`]
28. **Three link styles** (no underline + bold, underline + bold, plain). [`link-styles`]
29. **The menu button has no `aria-controls`,** and its label ("Toggle navigation") doesn't change when the menu is open.
30. **Typo in the news post:** "reherasal" in `weve-moved-may-2026.md`. This is content, so it needs your approval.

---

## Nice to have

31. **More of the photographs you already have.** There are four photographs, and `yccf2025.jpg` appears twice on the home page (in the hero and the gallery). The skill wants photographs to carry a place page. New shots of a rehearsal in the church hall, sections singing and audiences would help most. I won't use stock photos of other choirs.
32. **A hero entrance and one quiet "moment"** (the skill's photo- or type-led motion: for example the venue name set large, or a photo that "develops" on scroll). Small, but it's what lifts the site above a template.
33. **Respect reduced motion.** Hover lifts and `scroll-behavior: smooth` ignore `prefers-reduced-motion`.
34. **A real wordmark in the header.** Only the round "Y" mark shows. `full-logo.png` exists in `public/` and isn't used.
35. **A "next performance" line beside "next rehearsal"** on the home page, so audiences get the same one-glance answer singers get.

---

## Checker findings I'd waive, not fix

These come from the skill's own layout rules and don't suit this site, or would mean breaking your "keep contact details" instruction. I'd record each in `.taste-skill/waivers.json` with its reason rather than game the check:

- **`postcode`, `coordinates`, `map-link`:** the skill strips postcodes and map coordinates from a place's address. You've asked to keep contact details, and singers and audiences genuinely need the postcodes for satnav. Keep them.
- **`container-edges` (about 31 per page):** most are the checker measuring against its own kit grid (its `.wrap` lines), not this site's `.container`. Cards that run 24–744px at 768 are exactly on this site's container. The real ones are the centred, full-width join block (covered by #21).
- **`section-height`, `one-section`, `hero-screen`, `hero-fill` on list and detail pages:** the skill wants every section to be exactly one or two screens tall and every hero to fill the first screen alone. That suits a marketing home page, but on Events, News and the detail pages it would push the actual list or article below the fold. I'd apply it to the **home page hero only**.
- **`no-visual` and `text-only` on article bodies and "Back to all…" bands:** a news article doesn't need a picture in every section. (I'd remove the "Back to all…" bands anyway, since the hero already has a back-link.)
- **`visual-caption`:** take the captions out only once the facts they carry (festival names, "Winners!") are in the copy (#18).

---

## Proposed changes, in priority order

Each group is one small commit (or two) on a new branch off `main`, re-checked with `consistency.mjs` and screenshots afterwards. No framework change, no new dependencies.

1. **Accessibility fixes** (no visual or copy change): `alt` text on all images, a visible `:focus-visible` ring that works on purple and white, a skip link, a `title` on the map iframe, `aria-controls` on the menu button, 44px tap targets in the footer and on back-links, footer text contrast above 4.5:1, the stray "·", and the 320px overflow.
2. **Join and booking routes:** add **Contact** to the header and footer navigation (and **Events** to the footer). Add a small **"Book us"** block, with its exact wording for your approval, giving the existing email for event bookings, on the Join page or a new `/contact` page (which do you prefer?). Repeat the free-trial action as a single button in the home hero.
3. **One button system:** one primary (solid) and one secondary (outline) style in one shape, a smaller nav copy of the primary, and hover lift only on things that are links.
4. **Home page restructure:** keep the hero photo on mobile; open with a first screen that is only the hero (choir photo plus the main action); put the next rehearsal right after it; drop the sparse three-column news grid in favour of an inline "latest" line or a two-column row; replace the stats with real facts; and use more of your existing photographs (and stop showing `yccf2025.jpg` twice).
5. **Colour and type:** keep the YCH purple as the brand colour, used on one band and the buttons; drop the gradients for flat colour (a flat purple, or a photograph, on the page heroes); trim the Google Fonts imports to what is used; and consider a stronger heading font (I'll show 2–3 options in screenshots first).
6. **Images and head:** responsive images through Astro's `<Image>` (built in, no new dependency), plus share tags and an `og:image` from an existing photo.
7. **Copy, only with your sign-off:** h1 and headings that name the choir ("York's mixed-voice barbershop chorus" or similar), clearer button labels ("Book a free trial rehearsal"), the "award-winning" evidence moved from the caption into the copy, the emoji replaced with small SVG icons, and the typo fixed. I'll send the exact before and after text for approval before committing.
8. **Optional polish:** reduced-motion support, the wordmark in the header, a hero entrance and one dealt moment.

### Decisions I need from you

- Approve, reorder or cut any of groups 1–8.
- **Bookers:** a new `/contact` page, or a "Book us" section on `/join`?
- **Colour:** keep the purple gradient, or move to flat purple? The skill bans gradients and violet on this kind of page; I'd keep your purple and drop the gradient.
- **Copy:** may I draft new h1, heading and button wording for your review? (Nothing is changed until you approve it.)
