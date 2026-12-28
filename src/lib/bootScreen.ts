/*
 * The startup screen in index.html (#boot): shown only while the site is not
 * ready yet. Called once the catalogue can be shown (or has failed and says
 * so); it fades out from wherever its fade-in had got to, then is removed.
 * Never waits for its own animation.
 */
/** The untouched element from index.html, so a later wait shows the very same screen. */
const original = import.meta.env.SSR
  ? undefined
  : (document.getElementById("boot")?.cloneNode(true) as HTMLElement | undefined)
// A page that arrived with its content (server HTML) starts with the screen off.
original?.classList.remove("is-done")

/** Brings the startup screen back for a wait with nothing else to show. */
export function showBootScreen() {
  if (!original) return
  document.getElementById("boot")?.remove()
  document.body.append(original.cloneNode(true))
}

export function dismissBootScreen() {
  const boot = document.getElementById("boot")
  if (!boot || boot.classList.contains("is-done")) return
  const opacity = getComputedStyle(boot).opacity
  if (opacity === "0") return boot.remove()
  // Hand the animated opacity over to the transition, then fade it out.
  boot.style.opacity = opacity
  boot.style.animation = "none"
  void boot.offsetWidth
  boot.classList.add("is-done")
  boot.style.opacity = ""
  window.setTimeout(() => boot.remove(), 500)
}
