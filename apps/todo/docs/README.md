# Todo app

A small Vite + React + TypeScript app that the feature factory changes.

Live app: https://doronbenzaken.github.io/MiniFeatureFactory/

## What it does

- Add a todo from the "New todo" field. Blank titles are ignored.
- Tick a todo's checkbox to mark it done, and tick it again to reopen it.
- Delete a todo with its Delete button.

## Where things live

- `src/todos.ts`: the todo list's state changes (add, toggle, delete).
- `src/App.tsx`: the screen.
- `tests/`: Vitest and React Testing Library tests.

## Run it

```sh
pnpm --filter @starter/todo dev     # local dev server
pnpm --filter @starter/todo check   # typecheck, lint and tests
```

## Deploys

The app is published on GitHub Pages by `.github/workflows/deploy-pages.yml`, together with the 3D office under `office/`.

- It runs on every push to `main` that touches `apps/todo/`, `office/`, `src/mastra/office/protocol.ts`, `pnpm-lock.yaml` or the workflow itself. You can also start it by hand from the Actions tab ("Deploy to GitHub Pages", then "Run workflow").
- It runs typecheck, lint and tests for both pages first, so a failing check stops the deploy and the live site stays on the last good version.
- It builds with the base path `/MiniFeatureFactory/`, because Pages serves the site under the repository's name.
- One-time setup: in the repository's Settings > Pages, set "Source" to "GitHub Actions".

To try the Pages build locally:

```sh
pnpm --filter @starter/todo build --base=/MiniFeatureFactory/
pnpm --filter @starter/todo exec vite preview --base=/MiniFeatureFactory/
```
