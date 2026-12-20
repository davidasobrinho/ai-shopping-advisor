# SOBRI advisor

A shopping advisor for SOBRI's cork collection. It's a prototype on a demo store with test stock.

## Run

- `npm start` opens the pages. No key, packages or AI needed.
- `npm test` runs every free check.
- `npm run build` rebuilds the data behind the pages from `evals/reports` and `data/`.

## Rules

- **Code for rules, AI for language and judgement.** Stock, discounts, size comparisons, health questions and access are decided in `src/` before or after the model speaks.
- The pages in `site/` call no API and need no key. `evals/site-check.mjs` protects this.
- Recorded replies are never edited. They come from `evals/reports` through `scripts/build-data.mjs`.
- Label sample data as sample data. Never present the prototype as a live product.
- Never commit keys, shopper messages or shopper photos.
- **Paid model calls need the owner's agreement first**, with the cost shown. One agreement covers one run. Keep `TEST_LOCK=on` in `.dev.vars`.

## Where things are

| Path | What |
|---|---|
| `site/` | The pages, and `widget.js` for the store |
| `src/worker.js` | The service and its API |
| `src/advisor.js` | The advisor: rules first, then the model |
| `src/courtesy.js`, `src/fit.js`, `src/categories.js` | Discount, size and safety rules |
| `src/tryon.js` | The Tasting: makes an image, then checks it |
| `skills/` | Seven short playbooks |
| `data/brands/sobri/` | What the advisor knows about SOBRI |
| `evals/` | Test questions, checks, reports and the judge test |
