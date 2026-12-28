import React from "react"
import ReactDOM from "react-dom/client"
import "./index.css"
import App from "./App"
import { fallBackToOriginalImages } from "./lib/imageFallback"
import { initMetaPixel } from "./lib/metaPixel"
import {
  catalogSettled,
  readyToTakeOver,
  takeServerPage,
  TakeOver,
} from "./lib/serverPage"
import { prefetchPages } from "./router/routes"
import { initializeCatalog } from "./services/catalog"

// Start the catalogue now, in parallel with React's first render, rather than
// from CatalogGate's effect once the tree has mounted.
void initializeCatalog().catch(() => {})
fallBackToOriginalImages()
// Meta Pixel queue now; Meta's script itself only once the page has loaded.
initMetaPixel()

const root = document.getElementById("root")!
const start = (app: React.ReactNode) =>
  ReactDOM.createRoot(root).render(<React.StrictMode>{app}</React.StrictMode>)

// With the page's content already in the HTML, the app replaces it once it can
// show the same page. Without it (private pages, SEO_HTML=off), it starts now.
const ready = readyToTakeOver(root)
if (ready)
  void ready.then(() => {
    takeServerPage(root)
    start(
      <TakeOver>
        <App />
      </TakeOver>,
    )
  })
else start(<App />)

// The other pages' code. After the server's HTML it waits for the catalogue
// too, which this page still needs.
window.addEventListener(
  "load",
  () => void (ready ? catalogSettled() : Promise.resolve()).then(prefetchPages),
  { once: true },
)
