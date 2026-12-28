/** Builds the <head> of a pre-rendered page. Pure functions; every value is escaped here and nowhere else. */
export type JsonLd = Record<string, unknown>
export type HeadData = {
  title: string
  description: string
  /** Absolute URL, or null on pages that have none (404). */
  canonical: string | null
  /** hreflang alternates, absolute, including the page itself. */
  alternates: { hreflang: string; href: string }[]
  robots: string
  og: { siteName: string; type: string; locale: string; alternateLocales: string[]; image?: { url: string; width: number; height: number; alt: string } }
  jsonLd: JsonLd[]
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

/** JSON inside <script>: "<" is escaped so no value can close the element. */
export const serializeJsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029")

/** Steps from the home page to this one, for search results. Addresses absolute. */
export const breadcrumbJsonLd = (steps: readonly { name: string; url: string }[]): JsonLd => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: steps.map((s, i) => ({ "@type": "ListItem", position: i + 1, name: s.name, item: s.url })),
})

export function renderHead(h: HeadData): string {
  const e = escapeHtml
  const meta = (key: "name" | "property", name: string, content: string) => `<meta ${key}="${name}" content="${e(content)}" />`
  const lines = [
    `<title>${e(h.title)}</title>`,
    meta("name", "description", h.description),
    meta("name", "robots", h.robots),
    ...(h.canonical ? [`<link rel="canonical" href="${e(h.canonical)}" />`] : []),
    ...h.alternates.map((a) => `<link rel="alternate" hreflang="${e(a.hreflang)}" href="${e(a.href)}" />`),
    meta("property", "og:site_name", h.og.siteName),
    meta("property", "og:type", h.og.type),
    meta("property", "og:title", h.title),
    meta("property", "og:description", h.description),
    ...(h.canonical ? [meta("property", "og:url", h.canonical)] : []),
    meta("property", "og:locale", h.og.locale),
    ...h.og.alternateLocales.map((l) => meta("property", "og:locale:alternate", l)),
    ...(h.og.image
      ? [
          meta("property", "og:image", h.og.image.url),
          meta("property", "og:image:width", String(h.og.image.width)),
          meta("property", "og:image:height", String(h.og.image.height)),
          meta("property", "og:image:alt", h.og.image.alt),
        ]
      : []),
    meta("name", "twitter:card", h.og.image ? "summary_large_image" : "summary"),
    ...h.jsonLd.map((d) => `<script type="application/ld+json">${serializeJsonLd(d)}</script>`),
  ]
  return lines.join("\n    ")
}
