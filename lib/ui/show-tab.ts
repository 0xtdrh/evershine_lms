/** ref of the open tab in a row that scrolls sideways (phone): brings it to the middle of the row, never moves the page. */
export function showTab(el: HTMLElement | null) {
  let row = el?.parentElement ?? null
  while (row && row !== document.body && row.scrollWidth <= row.clientWidth + 1) row = row.parentElement
  if (!el || !row || row === document.body) return
  const a = el.getBoundingClientRect(), b = row.getBoundingClientRect()
  if (a.left < b.left || a.right > b.right) row.scrollLeft += a.left + a.width / 2 - (b.left + b.width / 2)
}
