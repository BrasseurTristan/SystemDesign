import type { IsoNode, IsoPoint } from './types'

/** Taille d'une unité de grille en pixels écran. */
export const U = 36
const C = Math.cos(Math.PI / 6) // ≈ 0.866
const S = 0.5

export type XY = { x: number; y: number }

export function iso(x: number, y: number, z = 0): XY {
  return { x: (x - y) * C * U, y: (x + y) * S * U - z * U }
}

export function isoP(p: IsoPoint): XY {
  return iso(p[0], p[1], p[2] ?? 0)
}

export function pts(list: XY[]): string {
  return list.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
}

/** Polygone aux coins arrondis (rayon r px) sous forme de chemin SVG. */
export function roundedPath(list: XY[], r: number): string {
  const n = list.length
  let d = ''
  for (let i = 0; i < n; i++) {
    const prev = list[(i - 1 + n) % n]
    const cur = list[i]
    const next = list[(i + 1) % n]
    const a = towards(cur, prev, r)
    const b = towards(cur, next, r)
    d += `${i === 0 ? 'M' : 'L'}${a.x.toFixed(1)},${a.y.toFixed(1)} Q${cur.x.toFixed(1)},${cur.y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)} `
  }
  return d + 'Z'
}

function towards(from: XY, to: XY, dist: number): XY {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const len = Math.hypot(dx, dy) || 1
  const k = Math.min(dist, len / 2) / len
  return { x: from.x + dx * k, y: from.y + dy * k }
}

export function nodeSize(n: IsoNode): number {
  if (n.size) return n.size
  switch (n.shape) {
    case 'laptop':
      return 1.5
    case 'slab':
      return 1.3
    case 'cylinder':
      return 1
    default:
      return 1.15
  }
}

export function nodeHeight(n: IsoNode): number {
  if (n.height !== undefined) return n.height
  switch (n.shape) {
    case 'laptop':
      return 0.35
    case 'slab':
      return 0.45
    case 'cylinder':
      return 1.5
    case 'ghost':
      return 0
    default:
      return 1.3
  }
}

/** Point écran du « dessus » d'un nœud (pour badges et étiquettes). */
export function nodeTop(n: IsoNode, scale = 1): XY {
  return iso(n.at[0], n.at[1], nodeHeight(n) * scale + (n.shape === 'laptop' ? 1.1 : 0))
}

/** Centre visuel d'un nœud. */
export function nodeCenter(n: IsoNode, scale = 1): XY {
  return iso(n.at[0], n.at[1], (nodeHeight(n) * scale) / 2)
}

/** Polyligne (au sol) d'un lien, raccourcie pour s'arrêter au bord des nœuds. */
export function edgeGroundPoints(
  from: IsoNode,
  to: IsoNode,
  via: [number, number][] = [],
): [number, number][] {
  const raw: [number, number][] = [from.at, ...via, to.at]
  const out = raw.map((p) => [p[0], p[1]] as [number, number])
  const trim = (i: number, j: number, amount: number) => {
    const a = out[i]
    const b = out[j]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy) || 1
    const k = Math.min(amount, len * 0.45) / len
    out[i] = [a[0] + dx * k, a[1] + dy * k]
  }
  trim(0, 1, nodeSize(from) + 0.35)
  trim(out.length - 1, out.length - 2, nodeSize(to) + 0.35)
  return out
}

/** Interpolation le long d'une polyligne écran ; t dans [0, 1]. */
export function pointAlong(poly: XY[], t: number): XY {
  if (poly.length === 1) return poly[0]
  const segs: number[] = []
  let total = 0
  for (let i = 1; i < poly.length; i++) {
    const l = Math.hypot(poly[i].x - poly[i - 1].x, poly[i].y - poly[i - 1].y)
    segs.push(l)
    total += l
  }
  let d = Math.max(0, Math.min(1, t)) * total
  for (let i = 0; i < segs.length; i++) {
    if (d <= segs[i] || i === segs.length - 1) {
      const k = segs[i] ? d / segs[i] : 0
      return {
        x: poly[i].x + (poly[i + 1].x - poly[i].x) * k,
        y: poly[i].y + (poly[i + 1].y - poly[i].y) * k,
      }
    }
    d -= segs[i]
  }
  return poly[poly.length - 1]
}

export function polyLength(poly: XY[]): number {
  let total = 0
  for (let i = 1; i < poly.length; i++) {
    total += Math.hypot(poly[i].x - poly[i - 1].x, poly[i].y - poly[i - 1].y)
  }
  return total
}

/** Largeur d'un texte en JetBrains Mono (chasse fixe : 0,6 em). */
export function monoWidth(text: string, fontSize: number): number {
  return [...text].length * fontSize * 0.6
}
