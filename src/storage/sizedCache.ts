export type SizedCache<Entry> = {
  delete: (key: string) => void
  get: (key: string) => Entry | undefined
  /** Makes `key` the newest entry. One over `maxSize` on its own is not kept. */
  set: (key: string, entry: Entry) => void
}

/** A cache that drops its oldest entries once they pass `maxSize` together or `maxEntries` in number. */
export const createSizedCache = <Entry>(
  sizeOf: (entry: Entry) => number,
  maxSize: number,
  maxEntries: number = Number.POSITIVE_INFINITY,
): SizedCache<Entry> => {
  const entries = new Map<string, Entry>()
  let size = 0

  const forget = (key: string): void => {
    const entry = entries.get(key)
    if (entry !== undefined) {
      size -= sizeOf(entry)
      entries.delete(key)
    }
  }

  return {
    delete: forget,
    get: (key) => entries.get(key),
    set: (key, entry) => {
      forget(key)
      if (sizeOf(entry) > maxSize) {
        return
      }
      entries.set(key, entry)
      size += sizeOf(entry)
      for (const oldest of entries.keys()) {
        if (size <= maxSize && entries.size <= maxEntries) {
          break
        }
        forget(oldest)
      }
    },
  }
}
