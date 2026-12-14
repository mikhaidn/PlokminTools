# Ideas for later

Not planned yet. Each note says roughly what it would take.

## OCR for scanned PDFs
Make image-only pages searchable and selectable.
- Tesseract.js (WASM) or tesseract-wasm in a Web Worker; render each page to a canvas, recognise it, and lay an invisible text layer over the page.
- Cache results per file hash + page in IndexedDB so each page is done once.
- Self-host the worker, core and language data under `import.meta.env.BASE_URL` and lazy-load them, so the PWA still works offline and the viewer stays light until OCR is used.
- Cost: about 1–3 s per page on a laptop; English data is a few MB.
- Needs an OK for a second runtime dependency (CLAUDE.md keeps pdfjs-dist as the only one).

## Other web apps as a pane
Show another PWA beside a PDF.
- Easiest: a "web" pane with an iframe. It only works if the site allows framing (`X-Frame-Options` / `frame-ancestors`). Its storage is partitioned under Plokmin, so data from the standalone app may not show.
- Deeper: the app joins the Plokmin bus over `postMessage`, so it gets reading context and can run commands (needs changes on its side).
- Cleanest, for apps we own: bring them in as a tool under `tools/<slug>/`.

## Leftovers from the viewer's phase 0
- IndexedDB schema migrations.
- One session per tab (Web Locks) instead of last-writer-wins.
- A byte budget for stored files, evicting the least recently opened.
- Restoring popped-out panes with the session.
