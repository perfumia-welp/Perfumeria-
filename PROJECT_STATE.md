# Project state

Short record of where the work stands. Update it with each phase.

## Now

- **Phase 1, page HTML and real status codes:** built on `feature/seo-html` (from `origin/main` 879beb8). Committed locally. Not pushed, merged or deployed.
- How it works and how to switch it off: `README.md`, "Page HTML".

## Decisions

- **2026-12-28, foundation:** Perfumira copies small LUX Foundation files unchanged into `src/foundation/`, with the source commit and checksums in `SOURCE.json`. There is no foundation merge.
- **2026-12-28, articles SQL:** the draft `articles.sql` is kept outside the repo, at `D:\Front-End\Work\LuxuryPerfume\drafts\perfumira-articles-DRAFT-not-applied.sql`. It has not been run. Articles and Supabase changes are not part of Phase 1.

## Before going live

- Hostinger must keep the `build/` folder next to `dist/`. The startup log says `page HTML on` when it does.
- Check that Hostinger passes 404 and 503 answers through unchanged.

## Known limits

- Arabic product pages stay `noindex` until the product has an approved Arabic name.
- For about a minute after a restart, some box / no-box product cards have no price in the HTML. The app shows it as before.
- The figure in the home sale banner is filled in by the browser only.
- The unpushed work on the local `main` also changes `server.mjs`, `server/app.mjs` and `package.json`. Expect to reconcile them when merging.

## Rollback

Set `SEO_HTML=off` and restart, or redeploy 879beb8.
