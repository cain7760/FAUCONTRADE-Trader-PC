export function sortInstructionRows(rows, { key, direction }, getNumericValue) {
  if (!key || !direction) return rows
  const multiplier = direction === 'ascending' ? 1 : -1
  return [...rows].sort((a, b) => {
    const left = getNumericValue(a, key)
    const right = getNumericValue(b, key)
    if (left == null || right == null) return Number(left == null) - Number(right == null)
    return (left - right) * multiplier
  })
}

export function nextInstructionSort(current, key) {
  if (current.key !== key || !current.direction) return { key, direction: 'ascending' }
  return current.direction === 'ascending' ? { key, direction: 'descending' } : { key: null, direction: null }
}
