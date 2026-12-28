# Project state

Short record of where the work stands. Update it with each phase.

## Now

- **Phase 1, page HTML and real status codes:** built and reviewed on `feature/seo-html` (from `origin/main` 879beb8). Committed locally. Not pushed, merged or deployed.
- **Review of 2026-12-28:** 12 findings, 11 fixed, 1 left open (see Known limits). Home and listings no longer wait for the catalogue before the menu reacts.
- How it works and how to switch it off: `README.md`, "Page HTML".

## Waiting for a decision

- **Pushing the branch:** every earlier feature branch push started a Cloudflare build of `perfumeria` ("Workers Builds" on GitHub). Check in Cloudflare and Hostinger that a push to a branch other than `main` publishes nothing, then push.

## Decisions

- **2026-12-28, foundation:** Perfumira copies small LUX Foundation files unchanged into `src/foundation/`, with the source commit and checksums in `SOURCE.json`. There is no foundation merge.
- **2026-12-28, articles SQL:** the draft `articles.sql` is kept outside the repo, at `D:\Front-End\Work\LuxuryPerfume\drafts\perfumira-articles-DRAFT-not-applied.sql`. It has not been run. Articles and Supabase changes are not part of Phase 1.
- **2026-12-28, commit author:** Sherin-Khaled.
- **2026-12-28, deploy:** only after the review, with `SEO_HTML=off` as the fast rollback.
- **2026-12-28, later, not now:** Arabic product pages are `noindex`. Decide how to make them indexable.

## Before going live

- A push to `main` appears to deploy to Hostinger by itself (on 2026-11-25 the live files changed 28 seconds after the push). Treat a merge as a deploy.
- Hostinger must keep the `build/` folder next to `dist/`. The startup log says `page HTML on` when it does.
- Check that Hostinger passes 404 and 503 answers through unchanged.

## Known limits

- If the merchant removes more than 20% of the products at once, home and listings answer 503 to search engines for an hour, and the hour starts again after a restart. Visitors still get the site. Redeploying ends it, because the build counts the products again.
- Arabic product pages stay `noindex` until the product has an approved Arabic name.
- For about a minute after a restart, some box / no-box product cards have no price in the HTML. The app shows it as before.
- The figure in the home sale banner is filled in by the browser only.
- The unpushed work on the local `main` also changes `server.mjs`, `server/app.mjs` and `package.json`. Expect to reconcile them when merging.

## Rollback

Set `SEO_HTML=off` and restart, or redeploy 879beb8.
