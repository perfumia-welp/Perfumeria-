# Project state

Short record of where the work stands. Update it with each phase.

## Now

- **Phase 1, page HTML and real status codes:** built and reviewed on `feature/seo-html` (from `origin/main` 879beb8). On 2026-12-29 one push to `main` was approved. `SEO_HTML` is not set in Hostinger, so the feature is on as soon as `main` deploys. If `origin/main` contains this line, that push was made. This file was committed before the push, so the results of the live checks are not in it.
- **Next:** the live checks with the feature on, repeated 10 minutes later.
- **Review of 2026-12-28:** 12 findings, 11 fixed, 1 left open (see Known limits). Home and listings no longer wait for the catalogue before the menu reacts.
- How it works and how to switch it off: `README.md`, "Page HTML".

## Waiting for a decision

- **Arabic product pages:** whether and how to make them indexable. They stay `noindex` until then.

## Decisions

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
- Hostinger has to pass 404 and 503 answers through unchanged.

## Known limits

- Accepted for now, fix later: if the merchant removes more than 20% of the products at once, home and listings answer 503 to search engines for an hour, and the hour starts again after a restart. Visitors still get the site. Redeploying ends it, because the build counts the products again.
- Arabic product pages stay `noindex` until the product has an approved Arabic name.
- For about a minute after a restart, some box / no-box product cards have no price in the HTML. The app shows it as before.
- The figure in the home sale banner is filled in by the browser only.
- The unpushed work on the local `main` also changes `server.mjs`, `server/app.mjs` and `package.json`. Expect to reconcile them when merging.

## Rollback

- No Hostinger access is needed: push a new commit on `main` that has exactly the files of 879beb8. It is prepared locally as the branch `rollback/seo-html`. Never force push. If `main` has moved on since, make a new one.
- With Hostinger access, `SEO_HTML=off` and a restart switches off the page HTML only.
