import { createBrowserRouter } from "react-router"
import { basename, routes } from "./routes"

/** The browser's router. The routes themselves are in routes.tsx, which the server reads too (src/ssr). */
export const router = createBrowserRouter(routes, { basename })
