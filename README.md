# Perfumira

Bilingual (English / Arabic) luxury perfume storefront. React 19 + Vite 8 single-page app, with Supabase for customer accounts and the company's Welp catalogue for products.

## Requirements

- Node.js 22.12 or newer (`engines` in `package.json`; `.mise.toml` pins Node 22)
- npm (the deployment lockfile is `package-lock.json`)

## Build (Hostinger Node.js Web App)

| Setting | Value |
| --- | --- |
| Node.js version | 22.x |
| Install command | `npm ci` (installs dev dependencies too: Vite is needed to build) |
| Build command | `npm run build` |
| Start command | `npm start` (= `node server.mjs`; entry file `server.mjs`) |
| App base path | `/` (serve from the domain root) |

`server.mjs` (Express) serves the Vite build in `dist/`, answers every page with real HTML and a real status code (see Page HTML), and handles the form API:

- `POST /api/contact` — contact form (including `?topic=wholesale` and `?topic=track-order`), emailed to the store through Titan SMTP. Validated server-side, honeypot field, rate limited per visitor in memory (8 per 15 minutes), 32 KB body limit.
- `POST /api/newsletter` — footer newsletter sign-up. Validated server-side, honeypot field, rate limited per visitor in memory (6 per 15 minutes), 4 KB body limit. Adds the address to the private Supabase list through `subscribe_newsletter()` and answers `{ "ok": true }` whether the address is new or already on the list, so the form cannot reveal who is subscribed. No email is sent and no IP address is stored.
- `GET /api/health` — returns `{ "ok": true }`.

Every response from the app carries security headers (`server/securityHeaders.mjs`): a Content-Security-Policy built from what the site loads (inline scripts allowed only by their SHA-256 hash, read from the deployed `dist/index.html`), HSTS (one year, this host only), `X-Frame-Options: DENY` plus CSP `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` and `Cross-Origin-Opener-Policy: same-origin`. Adding a third-party script, image host or API means adding its origin there. Hostinger's static layer answers a few top-level files itself (`robots.txt`, `sitemap.xml`, `favicon.svg`, `social-preview.png`), without these headers; they are not pages.

Server tests (no email is sent; the mail transport and the subscriber list are faked): `npm run test:server`. Page HTML tests (builds the real renderer into a temporary folder, no network): `npm run test:seo`.

### Environment variables (server only, read at runtime)

Set these in Hostinger's environment variables for the web app. They are never in the browser bundle and must never get a `VITE_` prefix. Without `SMTP_PASS` the site runs and the contact form says sending is unavailable.

| Variable | Value |
| --- | --- |
| `SMTP_HOST` | `smtp.titan.email` |
| `SMTP_PORT` | `465` |
| `SMTP_SECURE` | `true` |
| `SMTP_USER` | `info@perfumira.net` |
| `SMTP_PASS` | the mailbox password (secret, Hostinger only) |
| `MAIL_FROM` | `Perfumira Website <info@perfumira.net>` |
| `MAIL_TO` | `info@perfumira.net` (contact, wholesale and track-order messages) |
| `ORDER_MAIL_TO` | `sales@perfumira.net` (order notifications). Optional: without it orders go to `MAIL_TO`. |
| `TRUST_PROXY` | Optional. Proxies in front of the app (default `1`), so the rate limit sees each visitor's address. |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional until the newsletter is closed to direct calls (`supabase/pending/newsletter-server-only/README.md`). Secret, never `VITE_`. |
| `CSP_MODE` | Optional. `enforce` (default), `report-only` or `off`. `report-only` is the emergency switch if the Content-Security-Policy ever blocks something: change it and restart, no rebuild needed. |
| `SEO_HTML` | Optional. `off` answers every page with `index.html` and 200, as before Page HTML existed. Any other value, or none, keeps it on. Change it and restart, no rebuild needed. |

The visitor's address is only the Reply-To; mail is always sent from `MAIL_FROM` to `MAIL_TO`.

The newsletter endpoint reads the Supabase settings at runtime: `SUPABASE_URL` (or `VITE_SUPABASE_URL`), and `SUPABASE_SERVICE_ROLE_KEY` when it is set, otherwise the public `SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_PUBLISHABLE_KEY`. The startup log says which (`newsletter on (server key)` or `(public key)`), never the key itself. Without a URL and a key the form says sign-up is unavailable. The same Supabase URL is the one allowed in the CSP `connect-src`, so it must be the project the build ships to browsers.

`npm run build` always builds the **LIVE** company catalogue. It never falls back to mock products: if the catalogue cannot load, the page shows an error with Retry.

### Environment variables (public, needed at build time)

Vite writes these values into the browser bundle when it builds, so set them in Hostinger **before** the build runs. Both are public browser values. Never use a Supabase secret or service_role key here.

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL (`https://<project-ref>.supabase.co`) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key (`sb_publishable_…`) |
| `VITE_SITE_URL` | `https://perfumira.net` (production domain for canonical and sitemap URLs). |
| `VITE_PRODUCT_SOURCE` | Optional. Leave unset for production (= `live`). |

Copy `.env.example` to `.env.local` for local work. `.env.local` is git-ignored and must stay that way. If the Supabase values are missing, the site still builds, but sign-in, accounts and order history show "not available".

### Page HTML

`server.mjs` sends each page with its title, description, canonical, hreflang, structured data and content already in the HTML (`server/seoPages.mjs`). The page is rendered by `build/seo/entry.js`, which `npm run build` makes from the site's own routes and components (`src/ssr/entry.tsx`), so there is no second list of pages and no second copy of any text. `build/` must be deployed together with `dist/`.

| Status | When |
| --- | --- |
| 200 | Every page of the site. Bag, checkout, account, sign-in, wishlist and search results also carry `noindex`; the private ones are sent without content. |
| 404 | No such page, guide or product. A product missing from the list is checked with Welp first. |
| 503 | A page that shows products while the catalogue cannot be read or looks incomplete (under 80% of the usual number of products). The body is still the ordinary app, so visitors can keep using the site. Pages without products stay 200. |

- **In the browser:** the server's page stays on screen until the app can show the same page, then the app replaces it and removes the server's structured data (`src/lib/serverPage.tsx`). On home and listings the menu, search, bag and footer start as soon as the app's code is ready; only the products wait for the catalogue (`src/lib/serverMain.tsx`). A button pressed or an option picked before that is repeated in the app. Browser check: `node scripts/audit/server-page.mjs` after `npm run build`.
- **Privacy:** the server renders every page for a signed-out visitor with an empty bag, from the address and the public catalogue only. It reads no cookie or sign-in, and keeps no rendered page.
- **Switch:** `SEO_HTML=off` and a restart. The startup log says `page HTML on` or `off`.
- **Safety net:** if `build/seo` is missing or a page fails to render, that request gets `index.html` with 200 and the reason is logged.
- **Home offer figure:** the server works out the highest current discount from the list and the option details (`saleHighlight` in `server/seoPages.mjs`), puts it in the page and answers `GET /api/sale-highlight`. A detail older than 10 minutes is not used. Without the figure (the Vite dev and preview servers, or `SEO_HTML=off`) the panel says "Selected Offers".
- **Copied files:** `src/foundation/` holds unchanged copies from LUX Foundation; `SOURCE.json` has the commit and checksums.

### Deep links (static hosting)

On static hosting without `server.mjs`, every route is client-side: `/products`, `/products/product-13143`, `/about`, `/contact`, `/sign-in`, `/account`, `/ar/products`, `/ar/products/product-13143`, and so on. The host must answer unknown paths with `index.html`. `public/.htaccess` (copied to `dist/.htaccess` by the build) does this for Apache/LiteSpeed:

- real files are served as-is
- a missing `/assets/…` file returns a true 404
- every other path returns `index.html`
- `index.html` is always revalidated

Hosts that ignore `.htaccess` need an equivalent "rewrite to /index.html" rule.

### Search engines (SEO)

- **Site address:** canonical, hreflang, Open Graph and sitemap URLs use the production domain `https://perfumira.net` (`src/config/site.ts`). Set `VITE_SITE_URL=https://perfumira.net` in Hostinger before the build; it overrides the default. Never point it at localhost or a tunnel.
- **One address:** pages on `www.perfumira.net` answer 301 to the same path and query on `https://perfumira.net` (`server/canonicalHost.mjs`). `/api` and real files are never redirected; put any payment callback or webhook under `/api`.
- **Google Search Console:** `public/googlecc6a1b5cc9f102a6.html` proves the site is ours. Never delete, rename or edit it: Google checks it again from time to time.
- **Sitemap:** `npm run build` first runs `scripts/seo/generate-sitemap.mjs` (the `prebuild` script). It reads the live catalogue and writes `public/sitemap.xml` and the `Sitemap:` line of `public/robots.txt`. If the catalogue cannot be read, the existing sitemap is kept and the build continues. Run it on its own with `npm run seo:sitemap`. Arabic product URLs are listed only once a product has our own Arabic name in Supabase `product_metadata`.
- **robots.txt:** `public/robots.txt` allows everything and points to the sitemap. Private pages (bag, checkout, account, sign-in, password pages, wishlist) and search results are kept out of results by a `noindex` robots meta tag on the page itself, not by robots.txt.
- **Indexing switch:** `.figma/make/site.json` → `robots.index` must stay `true` for the production site. `false` adds `noindex, nofollow` to every page and a `Disallow: /` robots.txt. Use it only for a private staging host.
- **Rendering:** titles, canonicals, hreflang and JSON-LD come from one set of rules (`src/lib/pageSeo.ts`, `src/lib/seo.ts`), used by the server for the page's HTML and by the app in the browser. With `SEO_HTML=off`, only the browser writes them.

## Development

```bash
npm ci
npm run dev           # http://localhost:8443
npm run typecheck
npm run test:products # catalogue adapter / repository unit tests
npm run test:seo      # page HTML and status codes
npm run build:mock    # production build against the mock catalogue (audits)
```

- **Catalogue source:** the dev server uses the **mock** catalogue by default. `?catalog=live` / `?catalog=mock` switches it for the browser tab, and a small dev-only badge shows which one is active. The badge and switch are absent from production builds.
- **Review tunnel:** on the dev server only, the review tunnel host listed in `src/services/catalog.ts` (`LIVE_REVIEW_HOSTS`) defaults to live; `vite.config.ts` allows that host.
- **Browser audits** (Playwright, PGlite migration tests) live in `scripts/audit/` with their own `package.json`. See `scripts/audit/README.md`.
- **Formatting:** only format named files (`npx oxfmt src/path/File.tsx`). Never run the formatter without paths.

## Product catalogue (Welp)

- Requests are direct, public `GET` calls from the browser to `https://api.welpstar.com/api/v1/businesses/84116/…`. No token, no secret, no server proxy.
- Every request sends the header `App-ID: WEBSITE` (configured in `src/config/catalog.ts`).
- Product images load from the company's object storage host.
- The Supabase Edge Function `supabase/functions/company-catalog` is a dormant fallback and is not deployed.

### Pending company confirmation

These are implemented as working assumptions and still need formal confirmation from the company:

- `App-ID: WEBSITE` as the official website application id
- currency is EGP (the API sends no currency)
- product type 1344 = men, 1382 = women
- price filter bands and box / no-box option handling
- product naming and casing, which are kept exactly as provided

## Supabase

Project: the Perfumeria Supabase project (its URL is given by `VITE_SUPABASE_URL`).

- **Auth:** email sign-up with confirmation, sign-in, password reset.
- **Customer data:** profiles, addresses and order history, plus supplemental product metadata (Arabic names, sizes).
- **Newsletter:** `newsletter_subscribers` (migration `20261022120000`) is private: no client can read, change or delete it, and visitors can only add an address through `subscribe_newsletter()` (via `POST /api/newsletter`). Read the list in the Supabase dashboard (Table Editor). Local tests: `node scripts/audit/newsletter-db.mjs`.
- **Migrations:** `supabase/migrations/` (all applied to the live project). Local tests: `node scripts/audit/database.mjs`.
- **Production domain setup:** in Authentication → URL Configuration, set the Site URL and add `https://<domain>/**` to Redirect URLs. Confirmation and reset emails then return to the live site in both languages.

## Project layout

- `src/` app source (`config/`, `services/`, `i18n/en|ar`, `pages/`, `components/`)
- `public/` static files copied into `dist/` (images, videos, `.htaccess`)
- `deploy/cloudflare/_headers` Cloudflare preview headers (noindex, caching), added to `dist/` only by Cloudflare builds (`WORKERS_CI=1`, or `DEPLOY_TARGET=cloudflare` for a manual `wrangler deploy`), never to the Hostinger build
- `deploy/cloudflare/previewRedirect.mjs` the Cloudflare Worker (`wrangler.jsonc`) that sends every address on the old preview (`*.workers.dev`) to the same one on `https://perfumira.net` with a 302. Hostinger never runs it
- `supabase/` migrations and (undeployed) Edge Functions
- `scripts/audit/` regression audits and tests
- `docs/`, `FRONTEND_HANDOFF.md` architecture and handoff notes
