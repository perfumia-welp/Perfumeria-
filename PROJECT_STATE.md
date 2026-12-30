# Project state

Short record of where the work stands. Update it with each phase.

## Now

- **Client fixes, round 1:** built on `feature/client-fixes` (from `origin/main` af3ebb4) and approved as one push to `main`. If `origin/main` contains this line, that push was made. The results of its live checks are not in this file, which was committed before the push. Items are from the live-site list of 2026-12-29:
  - 1: the Home offer panel shows at once; the server works out the figure. 2: Arabic numbers keep their order. 4: item codes and stray asterisks are removed where product text is shown (company data unchanged).
  - 5, 16, 17: the sale badge and Add to Bag are off the photos, the chat button is at the end of each page with a WhatsApp icon in the header, and the bag message is a row under the header.
  - 7: hidden until their pages exist: **Ingredients, Stockists, Privacy, Terms**. 8: the unconfirmed longevity of Extrait de Parfum is hidden.
  - 9: Arabic brand names find the brand (`src/config/brandAliases.ts`, for the client to review). 13: the discount and old price show before an option is picked. 18: neutral Arabic wording.
- **Previous release, one public address:** all live checks passed on 2026-12-29. The Google file and the www redirect were live 25 seconds after the push, the preview redirect after 64 seconds. No rollback.
- **One public address:** built on `feature/one-address` (from `origin/main` 1507921) and approved on 2026-12-29 as one push to `main`. If `origin/main` contains this line, that push was made. This file was committed before the push, so the results of the live checks are not in it.
  - `www.perfumira.net` pages answer 301 to `https://perfumira.net`, same path and query (`server/canonicalHost.mjs`). `/api` and real files are never redirected.
  - The Google Search Console file `googlecc6a1b5cc9f102a6.html` is in `public/`. It has to stay there permanently.
  - The Cloudflare preview sends every address to the same one on the live site with a 302 and `noindex` (`deploy/cloudflare/previewRedirect.mjs`).
- **Phase 1, page HTML and real status codes:** built and reviewed on `feature/seo-html` (from `origin/main` 879beb8). Pushed to `main` once on 2026-12-29 at 19:28 (879beb8 to 1507921), live about 29 seconds later with the feature on. No rollback was needed.
- **Live checks, 2026-12-29:** status codes, titles, canonicals, h1, `noindex` and linked CSS/JS passed at 19:29 and again 10 minutes later. Menu, product, add to cart and opening checkout work in English and Arabic, on phone and desktop. Not checked: saving a guest's bag through the real guest sign-up, and sending an order.
- **Browser test note:** the live tests refuse the guest sign-up, so the bag lasts for the visit only and a full page reload can empty it. 879beb8 does the same under that test. Open the bag with its icon, not by loading `/cart`.
- **Next:** find out whether Google gets Hostinger's visitor check (see Hosting).
- **Review of 2026-12-28:** 12 findings, 11 fixed, 1 left open (see Known limits). Home and listings no longer wait for the catalogue before the menu reacts.
- How it works and how to switch it off: `README.md`, "Page HTML".

## Waiting for a decision

- **Waiting for the client or for content work** (decided, not to be built yet):
  - 3: the Arabic FAQ and guide are in English.
  - 6: the "Grade A" stamp on the product photos.
  - 10: a "Pour Homme" product listed under Women.
  - 11: a 100 ml label on an 80 ml photo.
  - 12: duplicate product names.
  - 14: the About page says "450 fragrances".
  - 15: the Arabic About page differs from the English.
  - 19: the shared-link image is in English on Arabic pages.
- **Arabic brand names:** the client to review the list in `src/config/brandAliases.ts`.
- **Chat button:** it no longer floats. Say if it should float again; it covers text and fields when it does.
- **Arabic product pages:** whether and how to make them indexable. They stay `noindex` until then.

## Later

- Check that Supabase account emails (confirmation, password reset) always link to perfumira.net. The app asks for the address the visitor is on; the Supabase dashboard (Site URL, Redirect URLs, templates) has the last word.

## Decisions

- **Items 3, 6, 10, 11, 12, 14, 15 and 19** wait for the client or for content work.
- **Client fixes, deploy:** one normal push to `main` if tests, build and review pass, never forced. One rollback push is approved, only if the site is down or cart or checkout breaks. No order is placed during checks.
- **2026-12-29, one address:** the only public address is `https://perfumira.net`. The preview redirects to it.
- **2026-12-28, foundation:** Perfumira copies small LUX Foundation files unchanged into `src/foundation/`, with the source commit and checksums in `SOURCE.json`. There is no foundation merge.
- **2026-12-28, articles SQL:** the draft `articles.sql` is kept outside the repo, at `D:\Front-End\Work\LuxuryPerfume\drafts\perfumira-articles-DRAFT-not-applied.sql`. It has not been run. Articles and Supabase changes are not part of Phase 1.
- **2026-12-28, commit author:** Sherin-Khaled.
- **2026-12-28, deploy:** only after the review. (Its rollback, `SEO_HTML=off`, was replaced on 2026-12-29, see below.)
- **2026-12-29, how to deploy:** straight to `main` as a fast-forward, never forced. The feature branch is not pushed, so the branch-build settings in Cloudflare and Hostinger no longer matter for this work.
- **2026-12-29, switched on from the start:** the feature goes live switched on. There is no access to Hostinger for now, so `SEO_HTML` cannot be set there. This replaces the earlier plan to deploy with it off.
- **2026-12-29, rollback:** a commit on `main` that restores the files of 879beb8, not `SEO_HTML=off`. One rollback push is approved in advance, only if the site is down, pages are blank or unstyled, or product, cart or checkout is broken. Anything smaller is reported first.
- **2026-12-29, accepted for now:** the one-hour 503 when more than 20% of the products are removed at once (see Known limits). Fix later.
- **2026-12-29, Arabic product pages:** they stay `noindex` for now. Decide later.

## Hosting

- A push to `main` appears to deploy to Hostinger by itself (on 2026-11-25 the live files changed 28 seconds after the push). Treat a merge as a deploy.
- Hostinger must keep the `build/` folder next to `dist/`. If it is missing, broken or does not load within 10 seconds, the server still starts and sends the old empty app page with 200 for every address (tested 2026-12-29 with the production build and `npm start`). Live pages without content therefore mean that `build/` did not arrive.
- Hostinger has to pass 404 and 503 answers through unchanged. 404 confirmed live on 2026-12-29.
- Hostinger shows some new visitors "Checking your browser" with a 403 for about 4 to 8 seconds. It was there before this release, so it is not a reason to roll back. Report it separately from faults in our code. Check with URL Inspection in Search Console whether Google gets it.
- Hostinger does not document whether its proxy keeps the visitor's `Host` header, so the www redirect also reads `X-Forwarded-Host` when `Host` is a local name. If neither says `www.perfumira.net`, nothing is redirected.

## Known limits

- The product-card design switch for client reviews only showed on `*.workers.dev`, so it can no longer be reached there now that the preview redirects. It still works on the dev server and in builds with `VITE_ENABLE_DESIGN_PREVIEW=true`.
- Accepted for now, fix later: if the merchant removes more than 20% of the products at once, home and listings answer 503 to search engines for an hour, and the hour starts again after a restart. Visitors still get the site. Redeploying ends it, because the build counts the products again.
- Arabic product pages stay `noindex` until the product has an approved Arabic name.
- For about a minute after a restart, some box / no-box product cards have no price in the HTML. The app shows it as before.
- The Home offer figure comes from the server. It needs `server.mjs` with page HTML on: the Vite dev and preview servers, and `SEO_HTML=off`, show "Selected Offers" without a figure, and the offer window has no sale slide.
- For the figure, the server reads about 142 product details from the company again about every 8 minutes (about 18 a minute). Before, each visitor's browser read all of them.
- While the "added to your bag" message shows (about 2 seconds, 5 for a guest whose bag is not saved), the page moves down by its height.
- Arabic search knows brand names only, not product names or words such as "عطر".
- `scripts/audit/sale-ui.mjs` needs a preview build (`VITE_ENABLE_DESIGN_PREVIEW=true`). Its Home step finds none of its test products; the other 824 checks passed with that step left out.
- The unpushed work on the local `main` also changes `server.mjs`, `server/app.mjs` and `package.json`. Expect to reconcile them when merging.

## Rollback

- **Client fixes, round 1:** a new commit on `main` with exactly the files of af3ebb4 (keeps the www redirect and the Google file). Prepared locally as the branch `rollback/client-fixes`. Never force push.
- **One public address (2026-12-29):** a new commit on `main` that restores the files of 1507921, but keeps the Google file. One rollback push is approved in advance, only if the site is down, loops, or cart or checkout breaks.
- The points below are for the page HTML release before it.
- No Hostinger access is needed: push a new commit on `main` that has exactly the files of 879beb8. It is prepared locally as the branch `rollback/seo-html`. Never force push. If `main` has moved on since, make a new one.
- With Hostinger access, `SEO_HTML=off` and a restart switches off the page HTML only.
