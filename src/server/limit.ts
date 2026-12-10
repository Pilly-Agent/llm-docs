/** Fixed window request counter per key, held in memory. */
export function rateLimit(max: number, windowMs = 60_000, now: () => number = Date.now) {
  const hits = new Map<string, { start: number; count: number }>();
  return (key: string) => {
    const at = now();
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (at - v.start >= windowMs) hits.delete(k);
    }
    const entry = hits.get(key);
    if (!entry || at - entry.start >= windowMs) {
      hits.set(key, { start: at, count: 1 });
      return true;
    }
    entry.count += 1;
    return entry.count <= max;
  };
}
