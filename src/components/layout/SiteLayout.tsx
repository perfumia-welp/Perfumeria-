import { useEffect, useMemo, useRef, type MouseEvent } from "react"
import {
  Outlet,
  ScrollRestoration,
  useLocation,
  useMatches,
} from "react-router"
import { brand, getSiteNavigation } from "@/data/site"
import { useI18n } from "@/i18n/i18nContext"
import { stripLocale } from "@/i18n/locales"
import { dismissBootScreen, showBootScreen } from "@/lib/bootScreen"
import { setDocumentMeta } from "@/lib/documentMeta"
import { trackMetaEvent } from "@/lib/metaPixel"
import {
  matchedPage,
  pagePath,
  pageSeo,
  seoDocumentMeta,
} from "@/lib/pageSeo"
import { paths, showsBeforeCatalog } from "@/router/paths"
import NotFoundPage from "@/pages/NotFoundPage"
import OfferSpotlightGate from "@/components/spotlight/OfferSpotlightGate"
import { useCatalogState } from "@/hooks/useCatalogState"
import { catalogHasGender } from "@/services/catalog"
import ContactLauncher, { MobileWhatsApp } from "./ContactLauncher"
import Footer from "./Footer"
import Header from "./Header"
import InstantScrollOnNavigate from "./InstantScrollOnNavigate"

/**
 * Path of the last Meta PageView. Module-level, so a remount of the layout
 * (or Strict Mode running effects twice) never repeats one.
 */
let lastPageView: string | undefined

/**
 * Meta PageView: the first page and each route change. Filter, sort and View
 * More only change the query string, which is the same page. Rendered
 * before the page itself, because React runs effects in render order: so a
 * page's own events (ViewContent, InitiateCheckout) always follow its
 * PageView, as Meta expects.
 */
function MetaPageView({ path }: { path: string }) {
  useEffect(() => {
    if (lastPageView === path) return
    lastPageView = path
    trackMetaEvent("PageView")
  }, [path])
  return null
}

/** Shared frame for every page: skip link, header, main landmark, footer. */
export default function SiteLayout() {
  const mainRef = useRef<HTMLElement>(null)
  const { pathname, search, hash } = useLocation()
  const matches = useMatches()
  const { t, locale } = useI18n()
  // Product titles follow the live catalogue as it loads.
  const catalog = useCatalogState()
  const previousPage = useRef(stripLocale(pathname))

  const { params, unknownLanguage, handle } = matchedPage(matches)
  const page = pagePath(pathname)
  const seo = pageSeo({
    handle,
    slug: params.slug,
    pathname,
    search,
    locale,
    t,
    catalog,
  })

  /*
   * Some visits mount before the first products (CatalogGate). If one moves
   * on to a page that needs them, that page waits on the startup screen, as
   * it would have on a direct visit. The server never waits here: it renders
   * a page that needs products only when it has them (server/seoPages.mjs).
   */
  const catalogPending =
    !import.meta.env.SSR &&
    !catalog.available &&
    !showsBeforeCatalog(stripLocale(page)) &&
    !unknownLanguage
  useEffect(() => {
    if (catalogPending) showBootScreen()
    else dismissBootScreen()
  }, [catalogPending])

  useEffect(() => {
    setDocumentMeta(seoDocumentMeta(seo, locale))
  }, [
    seo.title,
    seo.description,
    seo.canonical,
    seo.translated,
    seo.indexable,
    seo.image,
    locale,
  ])

  // On a page change (not a filter/query or language change), move focus to
  // the new page's content so keyboard and screen-reader users start at the
  // top of it. Switching language leaves focus on the switcher.
  useEffect(() => {
    const page = stripLocale(pathname)
    if (previousPage.current === page) return
    previousPage.current = page
    if (!hash) mainRef.current?.focus({ preventScroll: true })
  }, [pathname, hash])

  const skipToContent = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    mainRef.current?.focus()
  }

  // The Unisex footer link follows the catalogue (shown once it has unisex products).
  const showUnisex = catalog.available && catalogHasGender("unisex")
  const site = useMemo(() => getSiteNavigation(t, showUnisex), [t, showUnisex])
  // WhatsApp is the launcher's own "Chat with us" action, so it is not
  // repeated among the accounts to follow.
  const launcherSocialLinks = useMemo(
    () => site.socialLinks.filter((link) => link.platform !== "whatsapp"),
    [site],
  )

  // Bag and Checkout keep the phone WhatsApp action in the page, below their
  // content, so it never floats over checkout, submit, quantity or remove.
  const sitePage = stripLocale(page)
  const dockWhatsApp =
    sitePage === paths.cart ||
    sitePage === paths.checkout ||
    sitePage.startsWith("/order/")

  return (
    <>
      <MetaPageView path={pathname} />
      <a className="skip-link" href="#main" onClick={skipToContent}>
        {t.navigation.skipToContent}
      </a>
      <Header
        brandName={brand.name}
        homeHref={brand.homeHref}
        accountHref={brand.accountHref}
        cartHref={brand.cartHref}
        navigation={site.mainNavigation}
      />
      <main id="main" ref={mainRef} tabIndex={-1}>
        {unknownLanguage ? (
          <NotFoundPage />
        ) : catalogPending ? (
          <div className="page-pending" />
        ) : (
          <Outlet />
        )}
        {dockWhatsApp && (
          <div className="mobile-whatsapp-dock">
            <MobileWhatsApp docked />
          </div>
        )}
      </main>
      <Footer
        brandName={brand.name}
        homeHref={brand.homeHref}
        content={site.footerContent}
        groups={site.footerGroups}
        socialLinks={site.socialLinks}
        newTabLabel={t.footer.social.newTab}
        legalLinks={site.legalLinks}
      />
      <ContactLauncher
        socialLinks={launcherSocialLinks}
        newTabLabel={t.footer.social.newTab}
        docked={dockWhatsApp}
      />
      {/* Once per browser session, after the page has loaded. */}
      {!unknownLanguage && <OfferSpotlightGate />}
      <InstantScrollOnNavigate />
      <ScrollRestoration />
    </>
  )
}
