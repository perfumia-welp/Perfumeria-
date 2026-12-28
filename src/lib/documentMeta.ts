/*
 * Per-route document metadata, updated on navigation. The server sends the
 * same values in the page's HTML (src/ssr); index.html carries the defaults.
 *
 * Canonical, hreflang and Open Graph URLs use the public site address
 * (config/site.ts, or VITE_SITE_URL) in production builds, so a preview or
 * temporary host never declares itself canonical. The dev server uses its own
 * origin. Which URL is canonical, which pages are indexable and which have a
 * translation is decided per route in lib/pageSeo.ts (lib/seo.ts holds the rules).
 */

import { SEO } from "@/config/site"
import { ogLocale, type Locale } from "@/i18n/locales"

/** App paths including the deploy base, one per language. */
export interface AlternatePaths {
  en: string
  ar: string
}

export interface DocumentMeta {
  title: string
  description: string
  locale: Locale
  /** App path (with query, if any) including the deploy base, or null for pages without one (404). */
  canonicalPath: string | null
  /** The page in each language; null when the page has no equivalent translation. */
  alternates: AlternatePaths | null
  /** False adds `noindex` (links are still followed). */
  indexable: boolean
  /** Absolute or root-relative image for social previews; the site default when absent. */
  image?: string
}

/** The origin canonical URLs are written with. */
export const siteOrigin = import.meta.env.DEV && !import.meta.env.SSR
  ? window.location.origin
  : (import.meta.env.VITE_SITE_URL || SEO.siteUrl).replace(/\/+$/, "")

/**
 * The temporary Cloudflare client preview (*.workers.dev) is never indexed.
 * Its X-Robots-Tag header comes from deploy/cloudflare/_headers, which is
 * only added to Cloudflare builds; this keeps the preview out of search
 * results even if a build ever goes out without it.
 */
const temporaryPreviewHost =
  !import.meta.env.SSR && /\.workers\.dev$/i.test(window.location.hostname)

/** Absolute URL on the public site for an app path ("/products" → "https://…/products"). */
export const absoluteUrl = (path: string) => new URL(path, siteOrigin).href

/** The robots rule of a page. */
export const robotsContent = (indexable: boolean) =>
  indexable && !temporaryPreviewHost
    ? "index, follow, max-image-preview:large"
    : "noindex, follow"

/** The page in each language, as [hreflang, absolute URL]. */
export const alternateLinks = ({ en, ar }: AlternatePaths) =>
  (
    [
      ["en", en],
      ["ar", ar],
      ["x-default", en],
    ] as const
  ).map(([hreflang, path]) => ({ hreflang, href: absoluteUrl(path) }))

/** Absolute social preview image; the site's own when the page has none. */
export const socialImage = (image?: string) =>
  absoluteUrl(image ?? `${import.meta.env.BASE_URL}${SEO.socialImage.slice(1)}`)

function upsertMeta(
  attribute: "name" | "property",
  key: string,
  content: string,
) {
  let element = document.head.querySelector<HTMLMetaElement>(
    `meta[${attribute}="${key}"]`,
  )
  if (!element) {
    element = document.createElement("meta")
    element.setAttribute(attribute, key)
    document.head.append(element)
  }
  element.content = content
}

/** Replaces the hreflang links (en, ar, x-default) or removes them. */
function setAlternates(alternates: AlternatePaths | null) {
  document.head
    .querySelectorAll('link[rel="alternate"][hreflang]')
    .forEach((link) => link.remove())
  if (!alternates) return
  for (const { hreflang, href } of alternateLinks(alternates)) {
    const link = document.createElement("link")
    link.rel = "alternate"
    link.hreflang = hreflang
    link.href = href
    document.head.append(link)
  }
}

export function setDocumentMeta({
  title,
  description,
  locale,
  canonicalPath,
  alternates,
  indexable,
  image,
}: DocumentMeta) {
  document.title = title
  upsertMeta("name", "description", description)
  upsertMeta("name", "robots", robotsContent(indexable))
  upsertMeta("property", "og:title", title)
  upsertMeta("property", "og:description", description)
  upsertMeta("property", "og:locale", ogLocale[locale])
  upsertMeta(
    "property",
    "og:locale:alternate",
    ogLocale[locale === "ar" ? "en" : "ar"],
  )
  upsertMeta("property", "og:image", socialImage(image))
  setAlternates(canonicalPath === null ? null : alternates)

  let canonical = document.head.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  )
  if (canonicalPath === null) {
    canonical?.remove()
    document.head.querySelector('meta[property="og:url"]')?.remove()
    return
  }
  const url = absoluteUrl(canonicalPath)
  if (!canonical) {
    canonical = document.createElement("link")
    canonical.rel = "canonical"
    document.head.append(canonical)
  }
  canonical.href = url
  upsertMeta("property", "og:url", url)
}
