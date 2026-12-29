/*
 * The Cloudflare preview (*.workers.dev) is no longer a second copy of the
 * site: every request goes to the same path and query on
 * https://perfumira.net. Temporary (302), so browsers do not remember it.
 *
 * Only wrangler.jsonc refers to this file. It is not part of dist/ and
 * nothing in server/ imports it, so the Hostinger site cannot run it.
 */
const LIVE_SITE = "https://perfumira.net"

export default {
  async fetch(request, env) {
    const { hostname, pathname, search } = new URL(request.url)
    // Any other host gets the built site. If this Worker were ever put on
    // perfumira.net itself, redirecting there would loop.
    if (!hostname.endsWith(".workers.dev")) return env.ASSETS.fetch(request)
    return new Response(null, {
      status: 302,
      headers: {
        Location: LIVE_SITE + pathname + search,
        "Cache-Control": "no-store",
        // deploy/cloudflare/_headers does not apply to a Worker's own answers.
        "X-Robots-Tag": "noindex, nofollow",
      },
    })
  },
}
