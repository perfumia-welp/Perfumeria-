import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from "react"
import { stripLocale } from "@/i18n/locales"
import { pairControls } from "@/lib/controlPairs"
import { metaPageView } from "@/lib/metaEvents"
import { pagePath } from "@/lib/pageSeo"
import {
  holdServerMain,
  isServerMainHeld,
  releaseServerMain,
} from "@/lib/serverMain"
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
 * the same page, complete: replacing it earlier would swap real content for
 * loading placeholders and back again. Home and listings are replaced in two
 * steps, because only their products need the whole catalogue: first
 * everything around <main>, then <main> itself (lib/serverMain.tsx).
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

// A failed full load is not the end while the first products may still come:
// until then the app would only have an empty page to show.
const isSettled = () =>
  getCatalogState().complete ||
  (getCatalogState().failed && isCatalogAvailable())

export const catalogSettled = () =>
  new Promise<void>((resolve) => {
    if (isSettled()) return resolve()
    const stop = subscribeCatalog(() => {
      if (!isSettled()) return
      stop()
      resolve()
    })
    // Failed before anything could be shown: the app shows its own error.
    initializeCatalog().catch(() => resolve())
  })

/** The app shows this page with placeholders until the products are in (home, listings). */
const hasPlaceholders = () =>
  showsBeforeCatalog(stripLocale(pagePath(router.state.location.pathname)))

/** The first products are in, or nothing could be loaded. */
const catalogUsable = () => initializeCatalog().catch(() => {})

/**
 * Product details the server used for this page (box / no-box prices, the
 * product of a product page), so the app starts with the same prices. It
 * still refreshes them from the company once shown.
 */
function takeServerDetails() {
  if (!isCatalogAvailable()) return
  const sent = document.getElementById("server-details")
  if (!sent) return
  try {
    seedProductDetails(JSON.parse(sent.textContent ?? "[]"))
  } catch {
    // Unreadable: the app fetches what it needs, as it does without them.
  }
  sent.remove()
}

/**
 * Home and listings start at once and keep the server's <main>. A product page
 * waits for the whole catalogue, so it does not change again; a text page needs
 * only what lets the app start. Details need the catalogue first; a product
 * page the server had no detail for asks for it now.
 */
const pageReady = async () => {
  await routerReady()
  if (hasPlaceholders()) return
  const { matches } = router.state
  const id = productIdFromSlug(matches[matches.length - 1]?.params.slug ?? "")
  await (id ? catalogSettled() : catalogUsable())
  takeServerDetails()
  if (id && isCatalogAvailable() && !getProductDetail(id, "en")) await loadProductDetail(id).catch(() => {})
}

/*
 * What a visitor did on the server's HTML, which has no code behind it: the
 * last button pressed and the options picked. Each is repeated on the app's
 * own control of the same kind, label and product (lib/controlPairs.ts).
 */
const CONTROLS = "button, input, select"
/** Copies the app adds so a rail can loop: never the visitor's own choice. */
const LOOP_COPY = '[inert][aria-hidden="true"]'
interface ServerControls {
  controls: HTMLElement[]
  keys: string[]
}
const inMain = (control: Element) => control.closest("#main") !== null
/** The last button pressed in <main> and around it: they are replaced at different times. */
let pressedInMain: HTMLElement | null = null
let pressedAround: HTMLElement | null = null
const notePress = (event: MouseEvent) => {
  const target = event.target as Element
  const button = target.closest?.("button") ?? null
  if (button && inMain(button)) pressedInMain = button
  else pressedAround = button
}
const stopNoting = () => document.removeEventListener("click", notePress, true)

const readControls = (controls: HTMLElement[]): ServerControls => ({
  controls,
  keys: controls.map(controlKey),
})
let around: ServerControls = { controls: [], keys: [] }
let inside: ServerControls = { controls: [], keys: [] }

/** Call just before the app replaces the page. */
export function takeServerPage(root: HTMLElement) {
  // While <main> is swapped the page must not get shorter, or the browser
  // would pull a visitor who has scrolled down back up. Undone in Finish.
  document.body.style.minHeight = `${document.documentElement.scrollHeight}px`
  const controls = [...root.querySelectorAll<HTMLElement>(CONTROLS)]
  around = readControls(controls.filter((control) => !inMain(control)))
  inside = readControls(controls.filter(inMain))
  const main = root.querySelector("#main")
  if (!main || !hasPlaceholders() || isSettled()) {
    stopNoting()
    takeServerDetails()
    return
  }
  const nodes = [...main.childNodes]
  const locationKey = router.state.location.key
  holdServerMain({
    nodes,
    locationKey,
    unisex: root.querySelector('footer a[href*="gender=unisex"]') !== null,
    onReplaced: () => {
      stopNoting()
      finishPage()
      // The visitor went to another page: nothing there is theirs to repeat.
      if (router.state.location.key !== locationKey) return
      window.setTimeout(() => repeatVisitorInput(inside, pressedInMain, true))
    },
  })
  void catalogSettled().then(() => {
    takeServerDetails()
    releaseServerMain()
  })
}

/** What a control is: kind, label, and the product of its card. */
const controlKey = (control: HTMLElement) =>
  JSON.stringify([
    control.tagName,
    control.getAttribute("type"),
    control.getAttribute("aria-label"),
    control.getAttribute("value"),
    control.textContent,
    control.closest("article, li")?.querySelector("a[href]")?.getAttribute("href"),
  ])

function repeatVisitorInput(
  { controls, keys }: ServerControls,
  button: HTMLElement | null,
  main: boolean,
) {
  const now = [
    ...document.querySelectorAll<HTMLElement>(`#root :is(${CONTROLS})`),
  ].filter(
    (control) => inMain(control) === main && !control.closest(LOOP_COPY),
  )
  const pairs = pairControls(keys, now.map(controlKey))
  const counterpart = (index: number) => {
    const pair = pairs[index]
    return pair === undefined ? undefined : now[pair]
  }
  controls.forEach((control, index) => {
    const match = counterpart(index)
    if (!match) return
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
    const match = counterpart(controls.indexOf(button))
    if (match) window.setTimeout(() => match.click())
  }
}

/** The app's page has replaced the server's: before the paint that shows it. */
function finishPage() {
  // The photos are already loaded: paint them with this frame, not the next.
  document.querySelectorAll<HTMLImageElement>("#root img").forEach((image) => {
    image.decoding = "sync"
  })
  // The page adds its own structured data right after this.
  document.head
    .querySelectorAll('script[type="application/ld+json"][data-server]')
    .forEach((script) => script.remove())
}

/** Resolves when the app can take over: at once unless the server sent the page's content. */
export function readyToTakeOver(root: HTMLElement): Promise<unknown> | undefined {
  if (!root.hasAttribute("data-server-page")) return undefined
  document.addEventListener("click", notePress, true)
  // The visitor is already looking at the page, and may leave before the app runs.
  metaPageView(router.state.location.pathname)
  const limit = new Promise((resolve) =>
    window.setTimeout(resolve, HANDOVER_LIMIT_MS),
  )
  return Promise.race([
    pageReady(),
    // The product is in the page already: without it the app would show a skeleton.
    Promise.all([limit, routerReady(), catalogUsable()]).then(takeServerDetails),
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
    // At once: the site scrolls smoothly otherwise (styles/base.css).
    if (at.current > 0)
      window.scrollTo({ top: at.current, behavior: "instant" })
    document.body.style.removeProperty("min-height")
    document.getElementById("root")?.removeAttribute("data-server-page")
    if (!isServerMainHeld()) finishPage()
  }, [at])
  // After React has finished this update, so each click is handled as a new one.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      repeatVisitorInput(around, pressedAround, false)
      if (!isServerMainHeld()) repeatVisitorInput(inside, pressedInMain, true)
    })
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
