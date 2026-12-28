import { useLayoutEffect, useSyncExternalStore } from "react"

/*
 * Home and listings: the app starts as soon as its code is ready, so the menu,
 * search and bag react, while the server's own <main> stays on screen until
 * the whole catalogue is in and the page can show the same products. Without
 * this the menu would wait for the catalogue, or real products would turn into
 * placeholders. Filled by lib/serverPage.tsx; always empty on the server.
 */
export interface ServerMain {
  /** The server's nodes themselves: loaded photos and picked options stay. */
  nodes: ChildNode[]
  /** Router location key of the page they belong to. */
  locationKey: string
  /** The server's footer had the Unisex link, which follows the catalogue. */
  unisex: boolean
  /** Runs once the app's page is in their place, before the browser paints. */
  onReplaced: () => void
}

let held: ServerMain | undefined
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const set = (next: ServerMain | undefined) => {
  if (held === next) return
  held = next
  listeners.forEach((listener) => listener())
}

export const holdServerMain = (main: ServerMain) => set(main)
export const releaseServerMain = () => set(undefined)
export const isServerMainHeld = () => held !== undefined

/** The server's content to keep showing, until it is released or the visitor goes elsewhere. */
export function useServerMain(locationKey: string) {
  const main = useSyncExternalStore(
    subscribe,
    () => held,
    () => undefined,
  )
  const current = main?.locationKey === locationKey ? main : undefined
  const left = main !== undefined && current === undefined
  useLayoutEffect(() => {
    if (left) releaseServerMain()
  }, [left])
  return current
}

/** Shows the server's nodes inside the app's own <main id="main">. */
export function ServerMainContent({ main }: { main: ServerMain }) {
  useLayoutEffect(() => {
    document.getElementById("main")?.prepend(...main.nodes)
    return () => {
      main.nodes.forEach((node) => node.remove())
      // After React has put the page in, still before the next paint.
      queueMicrotask(main.onReplaced)
    }
  }, [main])
  return null
}
