# Contributing

## Getting access

Ask a maintainer to add your GitHub account to the `York-City-Harmonisers` organisation with write access to this repository. You don't need Cloudflare access: Cloudflare deploys automatically whenever `main` changes.

## Workflow

1. Update `main` and create a branch for your change:

   ```bash
   git switch main && git pull
   ```

   ```bash
   git switch -c short-description-of-change
   ```

2. Make the change. Keep each branch to one feature or fix.
3. Check it before you push:

   ```bash
   npm test && npm run build
   ```

   Then look at the affected pages in `npm run dev`, on a narrow (mobile) window as well as a wide one.

4. Commit with a short message in the imperative, describing what changed: `Add spring concert event`, `Fix nav overlap on mobile`.
5. Push and open a pull request against `main`. Describe what changed and why, and include a screenshot for visual changes.
6. Another contributor reviews before it is merged. Don't push directly to `main`.
7. Once merged, Cloudflare builds and deploys `main` to the live site automatically, usually within a few minutes. Check the live page afterwards.

## Working with AI agents

AI coding agents are welcome. Their instructions live in [AGENTS.md](AGENTS.md); `CLAUDE.md` points to the same file, so keep project guidance in `AGENTS.md` only.

You are responsible for what an agent produces: read the diff and check the result in a browser before opening a pull request. If you find yourself correcting an agent on the same thing twice, add the rule to `AGENTS.md` in your pull request so everyone's agents learn it.

### Larger features

For anything larger than a small change, write the plan down first, as was done for the Events feature:

- a design spec in `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md`
- an implementation plan in `docs/superpowers/plans/YYYY-MM-DD-<topic>.md`

Commit these with (or before) the code, so reviewers and other people's agents can see the intent.

## Code style

- TypeScript in strict mode (`tsconfig.json` extends `astro/tsconfigs/strict`).
- Two-space indentation, double quotes, semicolons in `.ts` and in `.astro` frontmatter.
- Plain CSS only. Use the tokens and shared classes in `src/styles/global.css`; component-specific styles go in that component's `<style>` block.
- Put logic in `src/lib/` as plain functions with a `*.test.ts` file beside them, rather than inline in pages.
