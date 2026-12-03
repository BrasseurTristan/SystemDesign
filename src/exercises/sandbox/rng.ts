/** Générateur pseudo-aléatoire déterministe (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Tirage selon une loi de Zipf sur n clés (clé 0 = la plus populaire). */
export function zipfSampler(n: number, s: number, rand: () => number) {
  const cdf: number[] = []
  let sum = 0
  for (let i = 1; i <= n; i++) {
    sum += 1 / Math.pow(i, s)
    cdf.push(sum)
  }
  return () => {
    const r = rand() * sum
    let lo = 0
    let hi = n - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (cdf[mid] < r) lo = mid + 1
      else hi = mid
    }
    return lo
  }
}
