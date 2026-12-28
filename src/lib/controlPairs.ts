/**
 * Finds each control of one page among the controls of another by what it is
 * (`key`), not by its position: the app adds controls the server's HTML does
 * not have, such as the pause button of a looping rail. Identical controls
 * pair in order, and only when both pages have the same number of them, so a
 * press is never repeated on something else. Returns indexes into `after`.
 */
export function pairControls(before: string[], after: string[]) {
  const places = (keys: string[]) => {
    const found = new Map<string, number[]>()
    keys.forEach((key, index) => {
      const list = found.get(key)
      if (list) list.push(index)
      else found.set(key, [index])
    })
    return found
  }
  const from = places(before)
  const to = places(after)
  return before.map((key, index) => {
    const own = from.get(key) ?? []
    const other = to.get(key) ?? []
    return own.length === other.length ? other[own.indexOf(index)] : undefined
  })
}
