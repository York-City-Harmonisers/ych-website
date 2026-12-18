# Contributing

## Getting access

Ask a maintainer to add your GitHub account to the `York-City-Harmonisers` organisation with write access to this repository. You don't need Cloudflare access: Cloudflare deploys automatically whenever `main` changes.

## Planning work

Use GitHub Issues as the shared to-do list (there are "Task" and "Bug" templates). Assign an issue to yourself before starting, so two people (or two agents) don't do the same work, and link it from your pull request with "Closes #12".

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
   npm run format && npm run check && npm test && npm run build
   ```

   Then look at the affected pages in `npm run dev`, on a narrow (mobile) window as well as a wide one.

4. Commit with a short message in the imperative, describing what changed: `Add spring concert event`, `Fix nav overlap on mobile`.
5. Push and open a pull request against `main`. The template asks what changed and why; include screenshots for visual changes.
6. GitHub Actions runs the same checks, and a code owner is asked to review. `main` is protected: a pull request needs passing checks and an approval before it can be merged.
7. Once merged, Cloudflare builds and deploys `main` to the live site automatically, usually within a few minutes. Check the live page afterwards.

## Working with AI agents

AI coding agents are welcome. Their instructions live in [AGENTS.md](AGENTS.md); `CLAUDE.md` points to the same file, so keep project guidance in `AGENTS.md` only.

You are responsible for what an agent produces: read the diff and check the result in a browser before opening a pull request. If you find yourself correcting an agent on the same thing twice, add the rule to `AGENTS.md` in your pull request so everyone's agents learn it.

### Larger features

For anything larger than a small change, write the plan down first, as was done for the Events feature:

- a design spec in `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md`
- an implementation plan in `docs/superpowers/plans/YYYY-MM-DD-<topic>.md`

Commit these with (or before) the code, so reviewers and other people's agents can see the intent. The existing ones were written with the "superpowers" agent plugin; it is optional, and the documents work as plain Markdown without it.

## Code style

- Formatting is handled by Prettier: run `npm run format`, or set your editor to format on save with the Prettier extension. CI fails on unformatted code.
- TypeScript in strict mode (`tsconfig.json` extends `astro/tsconfigs/strict`), checked by `npm run check`.
- Plain CSS only. Use the design system classes in `public/assets/system.css` and the tokens in `src/styles/global.css`; component-specific styles go in that component's `<style>` block.
- Put logic in `src/lib/` as plain functions with a `*.test.ts` file beside them, rather than inline in pages.

## Git blame

The whole codebase was reformatted with Prettier in one commit. To hide it from `git blame`, run this once in your clone:

```bash
git config blame.ignoreRevsFile .git-blame-ignore-revs
```

GitHub's blame view skips it automatically.
