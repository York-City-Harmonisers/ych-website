# CLAUDE.md

## Project Overview

Website for **York City Harmonisers**, an a cappella choir based in York. Built with Astro 5 (static output) and connected to **Strapi CMS** as the headless backend. Deployed on **Cloudflare Workers**.

## Tech Stack

- **Framework:** Astro 5 with TypeScript (strict mode)
- **Adapter:** `@astrojs/cloudflare` for edge deployment
- **CMS:** Strapi v5 (headless, fetched at build time)
- **Node:** v22.12.0 (see `.nvmrc`)

## Commands

```bash
npm run dev       # Start local dev server
npm run build     # Production build → dist/
npm run preview   # Serve dist/ locally
```

## Environment Variables

Copy `.env.example` to `.env` and populate:

| Variable | Description |
|---|---|
| `STRAPI_URL` | Strapi base URL, no trailing slash (e.g. `http://localhost:1337`) |
| `STRAPI_API_TOKEN` | Read-only API token from Strapi admin |
| `PREVIEW_SECRET` | Secret for draft preview mode |

## Architecture

```
src/
├── pages/          # File-based routing
│   ├── index.astro
│   ├── about.astro
│   ├── join.astro
│   ├── news/
│   │   ├── index.astro      # News listing
│   │   └── [slug].astro     # Dynamic post pages
│   └── api/
│       ├── preview.ts       # Enable draft preview
│       └── disable-preview.ts
├── components/
│   ├── Header.astro
│   ├── Footer.astro
│   └── StrapiBlocks.astro   # Rich text renderer for Strapi block content
├── layouts/
│   └── Layout.astro         # Base page layout
├── lib/
│   └── strapi.ts            # Strapi API client + TypeScript interfaces
├── styles/
│   └── global.css           # CSS design tokens + global styles
└── middleware.ts            # Sets CSP headers
```

## Strapi Integration

All content is fetched from Strapi using `src/lib/strapi.ts`. TypeScript interfaces for all content types are defined there. Content types include: homepage, about page, join page, global settings, and news posts.

Rich text from Strapi (block format) is rendered by `StrapiBlocks.astro`, which handles HTML escaping and link URL validation to prevent XSS.

## Preview Mode

Draft content can be previewed via `/api/preview?secret=<PREVIEW_SECRET>&slug=<slug>`. Disable with `/api/disable-preview`. The middleware sets CSP headers to allow Strapi iframe embeds during preview.

## Deployment

The site deploys to Cloudflare Workers. The Cloudflare adapter handles edge compatibility. Build output goes to `dist/`.
