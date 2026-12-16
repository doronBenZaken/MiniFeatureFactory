# Todo app

A small Vite + React + TypeScript app that the feature factory changes.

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
