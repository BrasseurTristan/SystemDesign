import { useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Minus, Plus, RotateCcw } from 'lucide-react'
import type { IsoLabel, IsoNode, NodeState, PacketSpec, Scene } from './types'
import { edgeGroundPoints, iso, isoP, monoWidth, nodeCenter, nodeHeight, nodeSize, polyLength, type XY } from './projection'
import { NodeView } from './Node'
import { ArrowDefs, EdgeView } from './Edge'
import { LabelView } from './Label'
import { PacketLayer, type PacketItem } from './Packets'

/** Vitesse des paquets en px/s quand la durée n'est pas imposée. */
const PACKET_SPEED = 300

export interface SceneViewProps {
  scene: Scene
  /** Identifiants visibles (nœuds, liens, étiquettes). Absent = tout. */
  show?: string[]
  states?: Record<string, NodeState>
  focus?: string[]
  extraLabels?: IsoLabel[]
  packets?: PacketItem[]
  t?: number
  interactive?: boolean
  /** Contenu SVG additionnel (zones cliquables du bac à sable…). */
  overlay?: ReactNode
  className?: string
  padding?: number
  /** Espace réservé (fraction de la hauteur) au-dessus et en dessous du schéma. */
  reserveTop?: number
  reserveBottom?: number
  /** Espace réservé à droite (fraction de la largeur). */
  reserveRight?: number
}

export function labelAnchor(label: IsoLabel, nodes: Map<string, IsoNode>): XY | null {
  let p: XY
  if (label.node) {
    const n = nodes.get(label.node)
    if (!n) return null
    p = nodeCenter(n)
  } else if (label.at) {
    p = isoP(label.at)
  } else return null
  return { x: p.x + (label.dx ?? 0), y: p.y + (label.dy ?? 0) }
}

/** Trajet écran d'un nœud à l'autre en suivant le lien qui les relie. */
export function hopPolyline(scene: Scene, a: string, b: string): XY[] | null {
  const nodes = new Map(scene.nodes.map((n) => [n.id, n]))
  const na = nodes.get(a)
  const nb = nodes.get(b)
  if (!na || !nb) return null
  const direct = scene.edges.find((e) => e.from === a && e.to === b)
  const reverse = scene.edges.find((e) => e.from === b && e.to === a)
  let ground: [number, number][]
  if (direct) ground = edgeGroundPoints(na, nb, direct.via)
  else if (reverse) ground = edgeGroundPoints(nb, na, reverse.via).reverse()
  else ground = edgeGroundPoints(na, nb)
  return ground.map(([x, y]) => iso(x, y, 0))
}

export function buildPackets(scene: Scene, specs: PacketSpec[], prefix = 'p'): PacketItem[] {
  const out: PacketItem[] = []
  specs.forEach((s, i) => {
    const hops: XY[][] = []
    for (let k = 1; k < s.path.length; k++) {
      const poly = hopPolyline(scene, s.path[k - 1], s.path[k])
      if (poly) hops.push(poly)
    }
    if (!hops.length) return
    const len = hops.reduce((a, h) => a + polyLength(h), 0)
    out.push({
      key: `${prefix}-${i}`,
      hops,
      start: s.delay ?? 0,
      dur: s.dur ?? len / PACKET_SPEED,
      kind: s.kind ?? 'req',
      returnKind: s.returnKind,
      stopAt: s.stopAt,
    })
  })
  return out
}

function bounds(scene: Scene, visible: (id: string) => boolean, extra: IsoLabel[], pad: number) {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  const add = (p: XY) => {
    x0 = Math.min(x0, p.x)
    y0 = Math.min(y0, p.y)
    x1 = Math.max(x1, p.x)
    y1 = Math.max(y1, p.y)
  }
  const nodes = new Map(scene.nodes.map((n) => [n.id, n]))
  for (const n of scene.nodes) {
    if (!visible(n.id)) continue
    const s = nodeSize(n)
    const h = nodeHeight(n) + (n.shape === 'laptop' ? 1.3 : 0) + 0.8
    add(iso(n.at[0] - s, n.at[1] + s, 0))
    add(iso(n.at[0] + s, n.at[1] - s, 0))
    add(iso(n.at[0] - s, n.at[1] - s, h))
    add(iso(n.at[0] + s, n.at[1] + s, -1))
  }
  for (const l of [...scene.labels.filter((l) => visible(l.id)), ...extra]) {
    const a = labelAnchor(l, nodes)
    if (!a) continue
    const w = monoWidth(l.text, 14) + 30 + (l.icon ? 22 : 0)
    add({ x: a.x - w / 2, y: a.y - 18 })
    add({ x: a.x + w / 2, y: a.y + 18 })
  }
  if (!isFinite(x0)) return { x: -200, y: -150, w: 400, h: 300 }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 }
}

export function SceneView({
  scene,
  show,
  states = {},
  focus,
  extraLabels = [],
  packets = [],
  t = 0,
  interactive = true,
  overlay,
  className,
  padding = 50,
  reserveTop = 0,
  reserveBottom = 0,
  reserveRight = 0,
}: SceneViewProps) {
  const visibleSet = useMemo(() => (show ? new Set(show) : null), [show])
  const visible = (id: string) => !visibleSet || visibleSet.has(id)
  const focusSet = focus ? new Set(focus) : null
  const dim = (id: string) => !!focusSet && !focusSet.has(id)
  const nodes = useMemo(() => new Map(scene.nodes.map((n) => [n.id, n])), [scene])

  const fit = useMemo(
    () => {
      const b = bounds(scene, visible, extraLabels, padding)
      const h = b.h / Math.max(0.2, 1 - reserveTop - reserveBottom)
      const w = b.w / Math.max(0.2, 1 - reserveRight)
      return { x: b.x, y: b.y - h * reserveTop, w, h }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scene, visibleSet, extraLabels, padding, reserveTop, reserveBottom, reserveRight],
  )

  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const w = fit.w / zoom
  const h = fit.h / zoom
  const cx = fit.x + fit.w / 2 + pan.x
  const cy = fit.y + fit.h / 2 + pan.y
  const viewBox = `${cx - w / 2} ${cy - h / 2} ${w} ${h}`

  const onPointerDown = (e: React.PointerEvent) => {
    if (!interactive) return
    if ((e.target as Element).closest('[data-interactive]')) return
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || !svgRef.current) return
    const rect = svgRef.current.getBoundingClientRect()
    const k = Math.max(w / rect.width, h / rect.height)
    setPan({ x: drag.current.px - (e.clientX - drag.current.x) * k, y: drag.current.py - (e.clientY - drag.current.y) * k })
  }
  const onPointerUp = () => {
    drag.current = null
  }

  const sortedNodes = scene.nodes
    .filter((n) => visible(n.id))
    .sort((a, b) => a.at[0] + a.at[1] - (b.at[0] + b.at[1]))

  const labels = [...scene.labels.filter((l) => visible(l.id)), ...extraLabels]

  return (
    <div className={`relative h-full w-full overflow-hidden bg-paper ${className ?? ''}`}>
      <motion.svg
        ref={svgRef}
        className={`absolute inset-0 h-full w-full ${interactive ? 'touch-none' : ''}`}
        style={{ cursor: interactive ? (drag.current ? 'grabbing' : 'grab') : 'default' }}
        initial={false}
        animate={{ viewBox }}
        transition={{ duration: drag.current ? 0 : 0.8, ease: [0.22, 1, 0.36, 1] }}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <ArrowDefs />
        <IsoGrid cx={cx} cy={cy} r={Math.max(w, h) * 0.75} />
        <AnimatePresence>
          {scene.edges
            .filter((e) => visible(e.id) && visible(e.from) && visible(e.to))
            .map((e) => {
              const from = nodes.get(e.from)
              const to = nodes.get(e.to)
              if (!from || !to) return null
              return <EdgeView key={e.id} edge={e} from={from} to={to} dimmed={dim(e.id)} />
            })}
        </AnimatePresence>
        <AnimatePresence>
          {sortedNodes.map((n) => (
            <motion.g
              key={n.id}
              initial={{ opacity: 0, y: -18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            >
              <NodeView node={n} state={states[n.id]} dimmed={dim(n.id)} />
            </motion.g>
          ))}
        </AnimatePresence>
        {overlay}
        <PacketLayer items={packets} t={t} />
        <AnimatePresence>
          {sortedNodes.map((n) => (
            <motion.g key={n.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <NodeView node={n} state={states[n.id]} dimmed={dim(n.id)} layer="overlay" />
            </motion.g>
          ))}
        </AnimatePresence>
        <AnimatePresence>
          {labels.map((l) => {
            const a = labelAnchor(l, nodes)
            if (!a) return null
            return <LabelView key={l.id + l.text} label={l} at={a} dimmed={dim(l.id)} />
          })}
        </AnimatePresence>
      </motion.svg>
      {interactive && (
        <div className="no-print absolute right-4 top-1/2 flex -translate-y-1/2 flex-col overflow-hidden rounded-lg border border-line bg-card/80 backdrop-blur">
          <button className="flex h-8 w-8 items-center justify-center text-ink hover:bg-subtle" aria-label="Zoomer" onClick={() => setZoom((z) => Math.min(3, z * 1.25))}>
            <Plus size={14} />
          </button>
          <button className="flex h-8 w-8 items-center justify-center text-ink hover:bg-subtle" aria-label="Dézoomer" onClick={() => setZoom((z) => Math.max(0.4, z / 1.25))}>
            <Minus size={14} />
          </button>
          <button
            className="flex h-8 w-8 items-center justify-center text-ink hover:bg-subtle"
            aria-label="Recentrer"
            onClick={() => {
              setZoom(1)
              setPan({ x: 0, y: 0 })
            }}
          >
            <RotateCcw size={13} />
          </button>
        </div>
      )}
    </div>
  )
}

/** Grille isométrique : traits fins tous les ½ et lignes marquées toutes les 2 unités, estompée sur les bords. */
export function IsoGrid({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const tw = 0.866 * 36
  const th = 18
  return (
    <g aria-hidden style={{ pointerEvents: 'none' }}>
      <defs>
        <pattern id="iso-grid" width={tw} height={th} patternUnits="userSpaceOnUse">
          <path d={`M0,0 L${tw},${th} M0,${th} L${tw},0`} stroke="var(--grid)" strokeWidth={0.8} fill="none" />
        </pattern>
        <pattern id="iso-grid-major" width={tw * 4} height={th * 4} patternUnits="userSpaceOnUse">
          <path d={`M0,0 L${tw * 4},${th * 4} M0,${th * 4} L${tw * 4},0`} stroke="var(--grid-major)" strokeWidth={1} fill="none" />
        </pattern>
        <radialGradient id="iso-grid-fade" cx={cx} cy={cy} r={r} gradientUnits="userSpaceOnUse">
          <stop offset="0.35" stopColor="#fff" stopOpacity={1} />
          <stop offset="1" stopColor="#fff" stopOpacity={0} />
        </radialGradient>
        <mask id="iso-grid-mask" maskUnits="userSpaceOnUse" x={-8000} y={-8000} width={16000} height={16000}>
          <rect x={-8000} y={-8000} width={16000} height={16000} fill="url(#iso-grid-fade)" />
        </mask>
      </defs>
      <g mask="url(#iso-grid-mask)">
        <rect x={-8000} y={-8000} width={16000} height={16000} fill="url(#iso-grid)" />
        <rect x={-8000} y={-8000} width={16000} height={16000} fill="url(#iso-grid-major)" />
      </g>
    </g>
  )
}
