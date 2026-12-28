# Perfumeria frontend audits

Reusable browser regression checks for the Perfumeria frontend. The audit package is intentionally separate from the application package.

## Install

From `scripts/audit/`:

```sh
npm install
```

The scripts use an installed Google Chrome by default. Set `CHROME_PATH` to use another Chrome executable.

## Expected servers

For production-preview checks, build the **mock** catalogue explicitly with `npm run build:mock` (plain `npm run build` now produces the live production catalogue) and run its Vite preview server from the project root. The audits default to `http://localhost:4173`; set `BASE_URL` when the preview uses another origin or deployment sub-path.

`DEV_URL` (a running Vite development server) is optional; no current check needs it.

## Commands

Run these from `scripts/audit/`:

- `npm run routing` — routes, navigation, titles, focus behavior, direct loads, 404 UI, mobile navigation, and focus containment.
- `npm run flows` — cart, catalogue filters/sort/URL state, search, forms, and account states.
- `npm run layout` — responsive overflow/layout checks and automated accessibility checks.
- `npm run consistency` — shared content, product, price, link, and image consistency.
- `npm run carousels` — hero and testimonial controls, timing, reduced motion, and responsive behavior.
- `npm run i18n` — English/Arabic: every `/ar` route at every width (lang/dir, overflow), untranslated text, localized metadata and hreflang, language switching that keeps the query, bag, wishlist, session, scroll and form input, Arabic search, mirrored arrows, RTL carousels and reduced motion.
- `npm run account` — signed-in account in English and Arabic: profile editing, saved-address create/edit/delete/default, order-request history (status wording, items, view all), loading errors with retry, signed-in checkout saving exactly one history record, guest checkout saving nothing, and sign-out.
- `npm run database` — applies `supabase/migrations/` to an in-process Postgres (PGlite, no network) with a small Supabase stand-in, then checks the tables, triggers, row level security and the `create_order_request` function as customers and signed-out visitors.
- `node newsletter-db.mjs` — applies the migrations to PGlite and checks the private newsletter list: visitors can only add an address through `subscribe_newsletter()` (normalized, duplicates answered `already_subscribed`, unsubscribed addresses reactivated) and can never read, count, change or delete subscribers.
- `node scripts/audit/minimum-order-e2e.mjs` (from the project root, after `vite build`) — the minimum order from Welp (`products_settings.minimum_order_amount`, via `server/orderRules.mjs` and `GET /api/order-rules`): prints the live value (GET only), then a switchable merchant value through the real rules module — 598 / 1,000 / 1,500 boundaries on the bag, direct `/checkout` and `/api/orders`, Buy 3 with a 1,500 minimum (compared after the promotion), a minimum raised during checkout, and Welp unavailable (checkout unavailable, 503 `order_rules_unavailable`, never a fallback minimum) then recovered; plus bag message only after a Checkout attempt, remaining amount, direct `/checkout` redirect, keyboard and mobile bar, EN/AR at 1440 and 390, and `/api/orders` refusing carts under the minimum on real SQL (PGlite) with a fake mail transport. Reads live product 14113 from Welp (GET only) so its option prices are current.
- `node scripts/audit/buy4-e2e.mjs` (from the project root, after `vite build`) — Buy 3 — Cheapest Item Free (`shared/buy4Promotion.mjs`): live Welp prices (14113, 13963, 13965; GET only) through the production verifier, bag progress note, Free badges and recalculation on quantity change and removal, cart = checkout = stored totals, 6 units / same-price tie, the minimum order checked after the promotion, `/api/orders` tampering (wrong free item, larger discount, changed price, no promotion), stored order (real SQL, PGlite), company email (fake transport) and order history, EN/AR at 1440 and 390. `BUY4_SHOTS=<dir>` saves screenshots.
- `node scripts/audit/perfume-sets-e2e.mjs` (from the project root, after `vite build`) — Perfume Set display names (`shared/perfumeSetName.mjs`): live Welp catalogue (GET only) through the Perfume Boxes listing (16 products), product page, search ("gift set" still works, "perfume set" finds every set displayed as "Perfume Set", 14121 found by its displayed name "Eau de Parfum Set"), bag, checkout, `/api/orders`, stored order (real SQL, PGlite; Welp name kept as the record), company email (fake transport) and order history, EN/AR. `PERFUME_SETS_SHOTS=<dir>` saves screenshots and the emails.
- `node scripts/audit/server-page.mjs` (from the project root, after `npm run build`) — the handover from the server's HTML to the app, with a made-up slow or failing catalogue and no outside requests: menu usable before the catalogue, products never replaced by placeholders, structured data always once, scroll position kept, early presses repeated once, nothing repeated after leaving, text pages not waiting for the catalogue.
- `npm run all` — runs the eight checks above in sequence.
- `npm run visual -- [/route ...]` — compares the current preview with an approved baseline. Set `BASELINE_URL` before running it; routes are optional.

Each command prints pass/fail details and console errors to the terminal and exits non-zero on failure. Visual captures are compared in memory; `scripts/audit/output/` is reserved for audit-generated output and is ignored by Git.

## Live catalogue checks

`npm run sale-ui` uses `HYBRID_AUDIT_URL` (default port 18560) for a local
live-mode build with all remote traffic intercepted. It checks sale badges,
price order, invalid prices, unselected ranges, selected-option changes and
control clearance in EN/AR at all eight audit widths. `BASELINE_URL` can point
to a prior live build to capture normal-card pixel comparisons. Screenshots
hide the unrelated floating contact widgets for unobstructed card review.

From the project root, `npm run test:products` runs the adapter, size parser,
repository and (unused) proxy tests with fixtures shaped like the live company
responses. No remote services are contacted. `npm run database` from this
directory also covers the supplemental tables and the proposed override columns
in PGlite.

`node hybrid.mjs` checks an isolated live-mode build at `http://127.0.0.1:8444`
(override with `HYBRID_AUDIT_URL`; 8444 is also another local project's dev
port, so 8450 is a safer choice). Build the production default (live) with
`npx vite build --outDir scripts/audit/output/hybrid-build`, then preview that
directory. Keep the main preview in mock mode. It needs the public Supabase
URL/key so the client can start, but answers every company API and Supabase
request with fixtures and aborts anything else: no live traffic leaves the test
browser. It covers the GET-only contract (App-ID, fixed paths, no N+1), merged
and partial metadata, gallery, EGP prices, box/no-box options as separate bag
lines, card Add to Bag opening the product page, EN/AR fallback,
search/filters, wishlist and catalogue failure/retry.

On the dev server, `?catalog=live` shows the real company catalogue (dev only).

## Signed-in checks

Protected screens (the account page) are rendered with `signInPreview()` from `lib.mjs`: it stores a fake, unexpired Supabase session in the test browser's localStorage and blocks all `/auth/v1/` requests, so nothing reaches Supabase. It proves the signed-in UI only, not real authentication. The storage key is derived from `VITE_SUPABASE_URL` in `.env.local` (or `.env`).

Account data (profile, addresses, orders, the order RPC) is served to these pages by `mockSupabase.mjs`, an in-memory stand-in for the Supabase REST API, so signed-in checks never reach the real project. `signInPreview(page)` starts a seeded account and returns its data for assertions; pass `createAccountData("empty")` for a new account. The real database rules are covered by `npm run database`.

The reviews carousel loops and drifts by design; its control checks run with reduced motion so positions are deterministic, and a separate check confirms the drift.
