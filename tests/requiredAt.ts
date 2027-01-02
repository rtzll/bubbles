export function requiredAt<T>(items: ArrayLike<T>, index: number): T {
  const item = items[index]
  if (item === undefined) throw new RangeError(`Expected an item at index ${index} (length ${items.length})`)
  return item
}
