import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from "react"
import { stripLocale } from "@/i18n/locales"
import { pagePath } from "@/lib/pageSeo"
import { showsBeforeCatalog } from "@/router/paths"
import { router } from "@/router/router"
import {
  getCatalogState,
  getProductDetail,
  initializeCatalog,
  isCatalogAvailable,
  loadProductDetail,
  productIdFromSlug,
  seedProductDetails,
  subscribeCatalog,
} from "@/services/catalog"

/*
 * The handover from the server's HTML (server/seoPages.mjs) to the app.
 *
 * A page that arrives with its content stays on screen until the app can show
 * the same page, complete, and is then replaced in one step. Starting earlier
 * would swap real content for loading placeholders and back again.
 */

/**
 * Never keep a visitor waiting longer than this for a page that reacts. A page
 * the app cannot show without products waits on for them: its startup screen
 * would replace what the visitor is reading.
 */
const HANDOVER_LIMIT_MS = 6000

const routerReady = () =>
  new Promise<void>((resolve) => {
    if (router.state.initialized) return resolve()
    const stop = router.subscribe((state) => {
      if (!state.initialized) return
      stop()
      resolve()
    })
  })

const catalogSettled = () =>
  new Promise<void>((resolve) => {
    const settled = () => getCatalogState().complete || getCatalogState().failed
    if (settled()) return resolve()
    const stop = subscribeCatalog(() => {
      if (!settled()) return
      stop()
      resolve()
    })
    // Failed before anything could be shown: the app shows its own error.
    initializeCatalog().catch(() => resolve())
  })

/** The first products are in, the load failed, or the app shows this page without them. */
const catalogUsable = () =>
  new Promise<void>((resolve) => {
    const usable = () =>
      isCatalogAvailable() ||
      getCatalogState().failed ||
      showsBeforeCatalog(stripLocale(pagePath(router.state.location.pathname)))
    if (usable()) return resolve()
    const stop = subscribeCatalog(() => {
      if (!usable()) return
      stop()
      resolve()
    })
    initializeCatalog().catch(() => resolve())
  })

/**
 * Product details the server used for this page (box / no-box prices, the
 * product of a product page), so the app starts with the same prices. It
 * still refreshes them from the company once shown.
 */
function takeServerDetails() {
  const sent = document.getElementById("server-details")
  if (!sent) return
  try {
    seedProductDetails(JSON.parse(sent.textContent ?? "[]"))
  } catch {
    // Unreadable: the app fetches what it needs, as it does without them.
  }
  sent.remove()
}

/** Details need the catalogue first; a product page the server had no detail for asks for it now. */
const pageReady = async () => {
  await Promise.all([routerReady(), catalogSettled()])
  if (!isCatalogAvailable()) return
  takeServerDetails()
  const { matches } = router.state
  const id = productIdFromSlug(matches[matches.length - 1]?.params.slug ?? "")
  if (id && !getProductDetail(id, "en")) await loadProductDetail(id).catch(() => {})
}

/*
 * What a visitor did on the server's HTML, which has no code behind it: the
 * last button pressed and the options picked. Its controls and the app's are
 * the same ones in the same order, so each is repeated on its counterpart.
 */
const CONTROLS = "button, input, select"
let controls: HTMLElement[] = []
let pressed: HTMLElement | null = null
const notePress = (event: MouseEvent) => {
  pressed = (event.target as Element).closest?.("button") ?? null
}

/** Call just before the app replaces the page. */
export function keepServerControls(root: HTMLElement) {
  document.removeEventListener("click", notePress, true)
  controls = [...root.querySelectorAll<HTMLElement>(CONTROLS)]
}

const sameControl = (a: HTMLElement, b?: HTMLElement) =>
  b !== undefined &&
  a.tagName === b.tagName &&
  a.getAttribute("aria-label") === b.getAttribute("aria-label") &&
  a.getAttribute("value") === b.getAttribute("value") &&
  a.textContent === b.textContent

function repeatVisitorInput() {
  const now = document.querySelectorAll<HTMLElement>(`#root :is(${CONTROLS})`)
  const button = pressed
  controls.forEach((control, index) => {
    const match = now[index]
    if (!sameControl(control, match)) return
    const picked =
      control instanceof HTMLInputElement &&
      control.checked &&
      !control.defaultChecked
    if (picked) match.click()
    if (control instanceof HTMLSelectElement && match instanceof HTMLSelectElement) {
      if (control.value === match.value) return
      match.value = control.value
      match.dispatchEvent(new Event("change", { bubbles: true }))
    }
  })
  // Last, so "Add to bag" sees the option picked before it.
  if (button) {
    const match = now[controls.indexOf(button)]
    if (sameControl(button, match)) window.setTimeout(() => match.click())
  }
  controls = []
  pressed = null
}

/** Resolves when the app can take over: at once unless the server sent the page's content. */
export function readyToTakeOver(root: HTMLElement): Promise<unknown> | undefined {
  if (!root.hasAttribute("data-server-page")) return undefined
  document.addEventListener("click", notePress, true)
  const limit = new Promise((resolve) =>
    window.setTimeout(resolve, HANDOVER_LIMIT_MS),
  )
  return Promise.race([
    pageReady(),
    Promise.all([limit, routerReady(), catalogUsable()]),
  ])
}

/** Runs before the app's own layout effects: where the visitor had scrolled to. */
function KeepScroll({ at }: { at: RefObject<number> }) {
  useLayoutEffect(() => {
    at.current = window.scrollY
  }, [at])
  return null
}

/** Runs after the app's layout effects, and before any page adds its structured data. */
function Finish({ at }: { at: RefObject<number> }) {
  useLayoutEffect(() => {
    // The router starts a page at the top; this one was already being read.
    if (at.current > 0) window.scrollTo(0, at.current)
    const root = document.getElementById("root")
    root?.removeAttribute("data-server-page")
    // The photos are already loaded: paint them with this frame, not the next.
    root?.querySelectorAll("img").forEach((image) => {
      image.decoding = "sync"
    })
    document.head
      .querySelectorAll('script[type="application/ld+json"][data-server]')
      .forEach((script) => script.remove())
  }, [at])
  // After React has finished this update, so each click is handled as a new one.
  useEffect(() => {
    const timer = window.setTimeout(repeatVisitorInput)
    return () => window.clearTimeout(timer)
  }, [])
  return null
}

/** Wraps the app when it replaces the server's HTML. */
export function TakeOver({ children }: { children: ReactNode }) {
  const scroll = useRef(0)
  return (
    <>
      <KeepScroll at={scroll} />
      {children}
      <Finish at={scroll} />
    </>
  )
}
