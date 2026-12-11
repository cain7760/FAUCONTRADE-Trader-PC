export function fitFilterBar(bar) {
  const style = getComputedStyle(bar)
  const gap = parseFloat(style.columnGap) || 0
  const available = bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  const optional = [...bar.querySelectorAll(':scope > .order-filter-optional')]
  const widths = optional.map(el => parseFloat(getComputedStyle(el).width))
  const fixed = [...bar.children].filter(el => el.matches('.order-symbol-filter, .order-filter-required, .filter-query, .el-button.is-link, .table-toolbar-actions'))
  const fixedWidth = fixed.reduce((sum, el) => {
    const style = getComputedStyle(el)
    // 工具栏的 auto 左边距是剩余空间，不能计入固定控件占用。
    const margins = el.matches('.table-toolbar-actions') ? 0 : (parseFloat(style.marginLeft) || 0) + (parseFloat(style.marginRight) || 0)
    return sum + el.getBoundingClientRect().width + margins
  }, 0)
  const more = bar.querySelector('.order-filter-more')
  const moreWidth = parseFloat(getComputedStyle(more).width)
  let count = widths.length
  while (count > 0) {
    const hasMore = count < widths.length || more.classList.contains('order-filter-more-required')
    const total = fixedWidth + widths.slice(0, count).reduce((sum, width) => sum + width, 0)
      + (hasMore ? moreWidth : 0) + gap * (fixed.length + count + Number(hasMore) - 1)
    if (total <= available) break
    count--
  }
  return count
}
