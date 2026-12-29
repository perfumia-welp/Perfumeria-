/*
 * One public address: pages asked for on www.perfumira.net are answered with
 * a 301 to the same path and query on https://perfumira.net.
 *
 * Called by server/app.mjs for pages only, after /api and real files have
 * been answered, so neither is ever redirected. A payment callback or webhook
 * added later belongs under /api for the same reason.
 */

export const SITE_ORIGIN = "https://perfumira.net"
const WWW_HOST = "www.perfumira.net"

/** Names only a proxy on the same machine uses to reach the app. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"])

const hostName = (value) => (value ?? "").trim().toLowerCase().replace(/:\d+$/, "")

/**
 * The host the visitor asked for. Hostinger does not document whether its
 * proxy keeps the Host header, so X-Forwarded-Host counts too, but only when
 * Host is a local name. A visitor who sends that header to perfumira.net
 * therefore cannot make it redirect to itself.
 */
function requestedHost(req) {
  const host = hostName(req.headers.host)
  if (!LOCAL_HOSTS.has(host)) return host
  // The nearest proxy adds its value last.
  return hostName(req.headers["x-forwarded-host"]?.split(",").at(-1))
}

/** Where a page request must go instead, or null to answer it here. */
export function canonicalRedirect(req) {
  if (req.method !== "GET" && req.method !== "HEAD") return null
  if (requestedHost(req) !== WWW_HOST) return null
  // Anything but a path ("@other.site", "http://other.site/") could turn the
  // address below into another site's.
  if (!req.originalUrl.startsWith("/")) return null
  return SITE_ORIGIN + req.originalUrl
}
