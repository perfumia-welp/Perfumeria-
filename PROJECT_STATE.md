# Project state

Short record of where the work stands. Update it with each phase.

## Now

- **Phase 1, page HTML and real status codes:** built and reviewed on `feature/seo-html` (from `origin/main` 879beb8). On 2026-12-29 one push to `main` was approved, to deploy it with the feature switched off (`SEO_HTML=off` set in Hostinger by the owner). If `origin/main` contains this line, that push was made. This file was committed before the push, so the results of the live checks are not in it.
- **Next:** the live checks with the feature off. Then the owner removes `SEO_HTML=off` in Hostinger and restarts, and the page HTML is checked live. Until that is recorded here, assume it is off.
- **Review of 2026-12-28:** 12 findings, 11 fixed, 1 left open (see Known limits). Home and listings no longer wait for the catalogue before the menu reacts.
- How it works and how to switch it off: `README.md`, "Page HTML".

## Waiting for a decision

- **Arabic product pages:** whether and how to make them indexable. They stay `noindex` until then.

## Decisions

- **2026-12-28, foundation:** Perfumira copies small LUX Foundation files unchanged into `src/foundation/`, with the source commit and checksums in `SOURCE.json`. There is no foundation merge.
- **2026-12-28, articles SQL:** the draft `articles.sql` is kept outside the repo, at `D:\Front-End\Work\LuxuryPerfume\drafts\perfumira-articles-DRAFT-not-applied.sql`. It has not been run. Articles and Supabase changes are not part of Phase 1.
- **2026-12-28, commit author:** Sherin-Khaled.
- **2026-12-28, deploy:** only after the review, with `SEO_HTML=off` as the fast rollback.
- **2026-12-29, how to deploy:** straight to `main` as a fast-forward, never forced. The feature branch is not pushed, so the branch-build settings in Cloudflare and Hostinger no longer matter for this work.
- **2026-12-29, order:** deploy with `SEO_HTML=off` first, switch on after the live checks. Rollback: set it back to `off` and restart.
- **2026-12-29, accepted for now:** the one-hour 503 when more than 20% of the products are removed at once (see Known limits). Fix later.
- **2026-12-29, Arabic product pages:** they stay `noindex` for now. Decide later.

## Before switching it on

- A push to `main` appears to deploy to Hostinger by itself (on 2026-11-25 the live files changed 28 seconds after the push). Treat a merge as a deploy.
- Hostinger must keep the `build/` folder next to `dist/`. The startup log says `page HTML on` when it does.
- Check that Hostinger passes 404 and 503 answers through unchanged.

## Known limits

- Accepted for now, fix later: if the merchant removes more than 20% of the products at once, home and listings answer 503 to search engines for an hour, and the hour starts again after a restart. Visitors still get the site. Redeploying ends it, because the build counts the products again.
- Arabic product pages stay `noindex` until the product has an approved Arabic name.
- For about a minute after a restart, some box / no-box product cards have no price in the HTML. The app shows it as before.
- The figure in the home sale banner is filled in by the browser only.
- The unpushed work on the local `main` also changes `server.mjs`, `server/app.mjs` and `package.json`. Expect to reconcile them when merging.

## Rollback

- Page HTML only: set `SEO_HTML=off` in Hostinger and restart.
- The whole release: revert its commits on `main` (the range after 879beb8) and push. That is another deploy.
