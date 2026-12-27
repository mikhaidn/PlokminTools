# PlokminTools: notes for Claude

- Vanilla TypeScript + Vite multi-page app. No UI framework; keep dependencies minimal (pdfjs-dist and @mediapipe/tasks-vision are the only runtime deps).
- Each tool lives in `tools/<slug>/` and is registered in `src/tools.ts`. Scaffold with `npm run new-tool`.
- Every page calls `installPalette(commands)` (`src/shared/palette.ts`). Expose tool actions as text commands (`id args`) so they work from ⌘K and from notes; throw an `Error` with a helpful message for bad args.
- Phone-as-controller games share `src/motion/` (pairing, clock, rollback, swing detection); keep game rules out of it.
- Games played with the body share `src/camera/` (camera, body tracking, the check, its lag; see its README); keep game rules out of it.
- A game joins the Game Lobby with `play` and `report` on `Phones`, plus an entry in `tools/lobby/games.ts` (see `tools/lobby/README.md`).
- Style only with tokens from `src/design/tokens.css` and classes from `src/design/components.css`.
- Put logic worth testing in pure modules (`*.ts` next to a `*.test.ts`); keep DOM wiring in `main.ts`.
- Before pushing, `npm run check` must pass (the pre-push hook runs it). Run `npm run test:all` (adds Playwright e2e) for anything touching UI behaviour.
- Asset URLs must work under the `/PlokminTools/` base: use `import.meta.env.BASE_URL`, or root-absolute paths in HTML (Vite rewrites them).
- Workflow: always land changes through a pull request to `main` (one PR per feature chunk, squash-merged), even when it will be auto-merged. Never push straight to `main`.
