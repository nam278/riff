/**
 * Map-backed LRU helper (v1.10). Both `/btw` conversations and Nghe chép
 * sessions are session-memory maps capped at the most recent entries; this is
 * the one place that defines touch/evict order. Pure: the input map is never
 * mutated.
 */

/**
 * Insert or refresh `key` with `value`, moving it to the newest slot and
 * evicting the oldest entries above `maxSize`. A `maxSize` of 0 keeps nothing.
 */
export function lruSet<K, V>(
  store: ReadonlyMap<K, V>,
  key: K,
  value: V,
  maxSize: number,
): Map<K, V> {
  const next = new Map(store);
  next.delete(key);
  next.set(key, value);
  while (next.size > maxSize) {
    const oldest = next.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    next.delete(oldest);
  }
  return next;
}
