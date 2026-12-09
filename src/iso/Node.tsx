import { useId } from 'react'
import { motion } from 'framer-motion'
import type { LucideIcon } from 'lucide-react'
import type { IsoNode, NodeColor, NodeState } from './types'
import { iso, monoWidth, nodeHeight, nodeSize, pts, type XY } from './projection'
import { useAnimatedNumber } from './useAnimatedNumber'

/**
 * Style sobre : toutes les machines partagent les mêmes gris.
 * La couleur n'apparaît que pour signaler un état (surcharge, panne).
 */
const GRAY = { top: 'var(--iso-top)', left: 'var(--iso-left)', right: 'var(--iso-right)', ink: 'var(--fg)' }
export const PALETTE: Record<NodeColor, { top: string; left: string; right: string; ink: string }> = {
  amber: GRAY,
  sky: GRAY,
  lilac: GRAY,
  mint: GRAY,
  rose: GRAY,
  stone: GRAY,
  peach: GRAY,
}
const HOT = { top: '#f7e3e0', left: '#ecc9c4', right: '#dfb1aa', ink: 'var(--danger)' }

const STROKE = 'var(--node-stroke)'
const SW = 1.4
const C = Math.cos(Math.PI / 6)

interface Props {
  node: IsoNode
  state?: NodeState
  dimmed?: boolean
  /** 'body' : le volume ; 'overlay' : noms, badges et jauges, dessinés au-dessus de tous les nœuds. */
  layer?: 'body' | 'overlay'
}

export function NodeView({ node, state = {}, dimmed, layer = 'body' }: Props) {
  const scale = useAnimatedNumber(state.scale ?? 1)
  const hot = state.status === 'hot'
  const down = state.status === 'down'
  const pal = hot ? HOT : GRAY
  const title = state.title ?? node.title
  const subtitle = state.subtitle ?? node.subtitle

  let body: React.ReactNode
  switch (node.shape) {
    case 'cylinder':
      body = <Cylinder node={node} pal={pal} scale={scale} hot={hot} />
      break
    case 'laptop':
      body = <Laptop node={node} />
      break
    case 'ghost':
      body = <Ghost node={node} />
      break
    default:
      body = <Block node={node} pal={pal} scale={scale} hot={hot} />
  }

  const topZ = nodeHeight(node) * scale + (node.shape === 'laptop' ? 1.25 : node.shape === 'cylinder' ? 0.35 : 0)
  const top = iso(node.at[0], node.at[1], topZ)
  const base = iso(node.at[0], node.at[1], 0)
  const s = nodeSize(node) * scale
  // « Data lake (lac de données) » : le nom anglais en majuscules, la traduction en minuscules, plus discrète.
  const flat = title?.replace('\n', ' ')
  const fr = flat?.match(/^(.*?) \((.+)\)$/)
  const pillText = flat ? (fr ? fr[1] : flat).toUpperCase() + (subtitle ? ` · ${subtitle}` : '') : null
  const pillNote = fr ? `(${fr[2]})` : undefined
  const pillY = top.y - 30

  if (layer === 'body')
    return (
      <motion.g animate={{ opacity: dimmed ? 0.3 : down ? 0.45 : 1 }} transition={{ duration: 0.4 }}>
        {node.shape !== 'ghost' && <CastShadow node={node} scale={scale} />}
        {body}
        {hot && <HotPulse node={node} scale={scale} />}
      </motion.g>
    )

  return (
    <motion.g animate={{ opacity: dimmed ? 0.3 : 1 }} transition={{ duration: 0.4 }}>
      {pillText && <Pill at={{ x: top.x, y: pillY }} text={pillText} note={pillNote} tone={hot ? 'danger' : undefined} />}
      {down && (
        <g transform={`translate(${top.x}, ${pillText ? pillY - 30 : top.y - 22})`}>
          <circle r={11} fill="var(--bg)" stroke="var(--danger)" strokeWidth={1.5} />
          <path d="M-4,-4 L4,4 M4,-4 L-4,4" stroke="var(--danger)" strokeWidth={1.8} strokeLinecap="round" />
        </g>
      )}
      {state.badge && !down && (
        <Pill
          at={{ x: top.x, y: pillText ? pillY - 30 : top.y - 24 }}
          text={state.badge}
          small
          tone={hot ? 'danger' : state.status === 'warn' ? 'warn' : state.status === 'ok' ? 'ok' : undefined}
        />
      )}
      {state.load !== undefined && <LoadBar at={{ x: base.x, y: base.y + s * 36 + 24 }} load={state.load} />}
    </motion.g>
  )
}

/* ---------- Pastille de nom (majuscules, mono) ---------- */

export function Pill({
  at,
  text,
  note,
  small,
  tone,
}: {
  at: XY
  text: string
  /** Traduction affichée après le nom, en minuscules et en gris. */
  note?: string
  small?: boolean
  tone?: 'danger' | 'warn' | 'ok'
}) {
  const fs = small ? 10.5 : 12
  const noteFs = fs - 1.5
  const noteW = note ? monoWidth(' ' + note, noteFs) + (note.length + 1) * 0.3 : 0
  const w = monoWidth(text, fs) + text.length * 0.9 + noteW + (small ? 16 : 24)
  const h = small ? 20 : 26
  const color = tone === 'danger' ? 'var(--danger)' : tone === 'warn' ? 'var(--warn)' : tone === 'ok' ? 'var(--ok)' : 'var(--fg)'
  return (
    <g transform={`translate(${at.x}, ${at.y})`}>
    <motion.g initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} fill="var(--pill)" stroke={color} strokeWidth={1.2} />
      <text
        y={fs * 0.36}
        textAnchor="middle"
        fontFamily="JetBrains Mono, monospace"
        fontSize={fs}
        fontWeight={500}
        letterSpacing={0.9}
        fill={color}
      >
        {text}
        {note && (
          <tspan fontSize={noteFs} fontWeight={400} letterSpacing={0.3} fill="var(--muted)">
            {' ' + note}
          </tspan>
        )}
      </text>
    </motion.g>
    </g>
  )
}

/* ---------- Ombre portée isométrique ---------- */

function CastShadow({ node, scale }: { node: IsoNode; scale: number }) {
  const [x, y] = node.at
  const s = nodeSize(node) * scale
  const len = Math.max(0.6, nodeHeight(node) * scale * 0.9)
  const P = (dx: number, dy: number) => iso(x + dx, y + dy, 0)
  const poly = [P(-s, s), P(s, s), P(s, s + len), P(-s, s + len)]
  return <polygon points={pts(poly)} fill="var(--fg)" opacity={0.05} />
}

/* ---------- Bloc (serveur, DNS, cache…) ---------- */

function Block({
  node,
  pal,
  scale,
  hot,
}: {
  node: IsoNode
  pal: typeof GRAY
  scale: number
  hot: boolean
}) {
  const [x, y] = node.at
  const s = nodeSize(node) * scale
  const h = nodeHeight(node) * scale
  const P = (dx: number, dy: number, z: number) => iso(x + dx, y + dy, z)
  const top = [P(-s, -s, h), P(s, -s, h), P(s, s, h), P(-s, s, h)]
  const left = [P(-s, s, h), P(s, s, h), P(s, s, 0), P(-s, s, 0)]
  const right = [P(s, -s, h), P(s, s, h), P(s, s, 0), P(s, -s, 0)]
  const stroke = hot ? 'var(--danger)' : STROKE
  // rainures « rack » sur la face gauche
  const grooves: React.ReactNode[] = []
  const n = Math.max(2, Math.round(h * 3))
  for (let i = 1; i <= n; i++) {
    const z = h * (0.18 + (0.64 * (i - 1)) / Math.max(1, n - 1))
    const a = P(-s * 0.75, s, z)
    const b = P(s * 0.25, s, z)
    grooves.push(
      <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--fg)" strokeOpacity={0.22} strokeWidth={1} />,
    )
  }
  const led = P(s * 0.62, s, h * 0.78)
  return (
    <g>
      <polygon points={pts(left)} fill={pal.left} stroke={stroke} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points={pts(right)} fill={pal.right} stroke={stroke} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points={pts(top)} fill={pal.top} stroke={stroke} strokeWidth={SW} strokeLinejoin="round" />
      {grooves}
      <circle cx={led.x} cy={led.y} r={2.2} fill={hot ? 'var(--danger)' : 'var(--ok)'} opacity={0.85} />
      {node.icon && <TopIcon icon={node.icon} at={iso(x, y, h)} size={Math.min(1.25, s * 1.05)} color={hot ? 'var(--danger)' : 'var(--fg)'} />}
    </g>
  )
}

/** Icône « imprimée » à plat sur la face supérieure. */
function TopIcon({ icon: Icon, at, size, color }: { icon: LucideIcon; at: XY; size: number; color: string }) {
  const k = (size * 36) / 24
  return (
    <g transform={`matrix(${C * k},${0.5 * k},${-C * k},${0.5 * k},${at.x},${at.y})`}>
      <Icon x={-12} y={-12} width={24} height={24} color={color} strokeWidth={1.5 / k + 0.6} />
    </g>
  )
}

/* ---------- Cylindre (base de données) ---------- */

function Cylinder({ node, pal, scale, hot }: { node: IsoNode; pal: typeof GRAY; scale: number; hot: boolean }) {
  const r = nodeSize(node) * scale
  const h = nodeHeight(node) * scale
  const base = iso(node.at[0], node.at[1], 0)
  const topC = iso(node.at[0], node.at[1], h)
  const rx = r * Math.SQRT2 * C * 36
  const ry = r * Math.SQRT2 * 0.5 * 36
  const grad = useId()
  const stroke = hot ? 'var(--danger)' : STROKE
  const body = `M${topC.x - rx},${topC.y} L${base.x - rx},${base.y} A${rx},${ry} 0 0 0 ${base.x + rx},${base.y} L${topC.x + rx},${topC.y} Z`
  const rings = [0.33, 0.66].map((f) => {
    const cy = base.y - (base.y - topC.y) * f
    return (
      <path
        key={f}
        d={`M${base.x - rx},${cy} A${rx},${ry} 0 0 0 ${base.x + rx},${cy}`}
        fill="none"
        stroke="var(--fg)"
        strokeOpacity={0.22}
        strokeWidth={1}
      />
    )
  })
  return (
    <g>
      <defs>
        <linearGradient id={grad} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={pal.left} />
          <stop offset="1" stopColor={pal.right} />
        </linearGradient>
      </defs>
      <path d={body} fill={`url(#${grad})`} stroke={stroke} strokeWidth={SW} strokeLinejoin="round" />
      {rings}
      <ellipse cx={topC.x} cy={topC.y} rx={rx} ry={ry} fill={pal.top} stroke={stroke} strokeWidth={SW} />
      {node.icon && <TopIcon icon={node.icon} at={topC} size={r * 1.1} color={hot ? 'var(--danger)' : 'var(--fg)'} />}
    </g>
  )
}

/* ---------- Ordinateur portable posé sur un socle ---------- */

function Laptop({ node }: { node: IsoNode }) {
  const [x, y] = node.at
  const s = nodeSize(node)
  const h = nodeHeight(node)
  const P = (dx: number, dy: number, z: number) => iso(x + dx, y + dy, z)
  const top = [P(-s, -s, h), P(s, -s, h), P(s, s, h), P(-s, s, h)]
  const left = [P(-s, s, h), P(s, s, h), P(s, s, 0), P(-s, s, 0)]
  const right = [P(s, -s, h), P(s, s, h), P(s, s, 0), P(s, -s, 0)]
  const z = h + 0.02
  const bx0 = -0.7
  const bx1 = 0.6
  const by0 = -0.62
  const by1 = 0.62
  const kz = z + 0.07
  const base = [P(bx0, by0, kz), P(bx1, by0, kz), P(bx1, by1, kz), P(bx0, by1, kz)]
  const baseSide = [P(bx0, by1, kz), P(bx1, by1, kz), P(bx1, by1, z), P(bx0, by1, z)]
  const baseFront = [P(bx1, by0, kz), P(bx1, by1, kz), P(bx1, by1, z), P(bx1, by0, z)]
  const screen = [P(bx0, by0, kz), P(bx0, by1, kz), P(bx0 - 0.18, by1, kz + 1.1), P(bx0 - 0.18, by0, kz + 1.1)]
  const lerp = (a: XY, b: XY, t: number): XY => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  const inner = (u: number, v: number) => lerp(lerp(screen[0], screen[1], u), lerp(screen[3], screen[2], u), v)
  const display = [inner(0.08, 0.1), inner(0.92, 0.1), inner(0.92, 0.9), inner(0.08, 0.9)]
  const lines = [0.7, 0.56, 0.42].map((v, i) => (
    <polyline
      key={i}
      points={pts([inner(0.18, v), inner(i === 0 ? 0.8 : 0.62, v)])}
      stroke="var(--fg)"
      strokeOpacity={0.35}
      strokeWidth={1.6}
    />
  ))
  const pad = [P(0.2, -0.24, kz), P(0.46, -0.24, kz), P(0.46, 0.24, kz), P(0.2, 0.24, kz)]
  const keys = [-0.5, -0.32, -0.14].map((kx) => {
    const a = P(kx, -0.5, kz)
    const b = P(kx, 0.5, kz)
    return <line key={kx} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--fg)" strokeOpacity={0.2} strokeWidth={1} />
  })
  return (
    <g>
      <polygon points={pts(left)} fill="var(--iso-left)" stroke={STROKE} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points={pts(right)} fill="var(--iso-right)" stroke={STROKE} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points={pts(top)} fill="var(--iso-top)" stroke={STROKE} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points={pts(baseSide)} fill="var(--iso-left)" stroke={STROKE} strokeWidth={1} />
      <polygon points={pts(baseFront)} fill="var(--iso-right)" stroke={STROKE} strokeWidth={1} />
      <polygon points={pts(base)} fill="var(--iso-top)" stroke={STROKE} strokeWidth={1.2} strokeLinejoin="round" />
      {keys}
      <polygon points={pts(pad)} fill="none" stroke="var(--fg)" strokeOpacity={0.3} strokeWidth={1} />
      <polygon points={pts(screen)} fill="var(--iso-right)" stroke={STROKE} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points={pts(display)} fill="var(--iso-top)" />
      {lines}
    </g>
  )
}

/* ---------- Emplacement vide (bac à sable) ---------- */

function Ghost({ node }: { node: IsoNode }) {
  const [x, y] = node.at
  const s = nodeSize(node)
  const P = (dx: number, dy: number) => iso(x + dx, y + dy, 0)
  return (
    <polygon
      points={pts([P(-s, -s), P(s, -s), P(s, s), P(-s, s)])}
      fill="var(--subtle)"
      fillOpacity={0.6}
      stroke="var(--muted)"
      strokeWidth={1.2}
      strokeDasharray="5 5"
    />
  )
}

/* ---------- Décorations d'état ---------- */

function HotPulse({ node, scale }: { node: IsoNode; scale: number }) {
  const s = nodeSize(node) * scale
  const base = iso(node.at[0], node.at[1], 0)
  return (
    <motion.ellipse
      cx={base.x}
      cy={base.y}
      rx={s * 2.4 * 36 * C}
      ry={s * 1.2 * 36}
      fill="none"
      stroke="var(--danger)"
      strokeWidth={1.5}
      initial={{ opacity: 0.7, scale: 0.85 }}
      animate={{ opacity: 0, scale: 1.25 }}
      transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }}
      style={{ transformOrigin: `${base.x}px ${base.y}px`, transformBox: 'view-box' }}
    />
  )
}

function LoadBar({ at, load }: { at: XY; load: number }) {
  const w = 56
  const v = Math.max(0, Math.min(1, load))
  const fill = load > 0.9 ? 'var(--danger)' : 'var(--fg)'
  return (
    <g transform={`translate(${at.x - w / 2}, ${at.y})`}>
      <rect width={w} height={4} rx={2} fill="var(--line)" />
      <motion.rect height={4} rx={2} fill={fill} animate={{ width: Math.max(0.01, w * v) }} transition={{ duration: 0.3 }} />
      <text
        x={w + 6}
        y={5}
        fontFamily="JetBrains Mono, monospace"
        fontSize={10.5}
        fill={load > 0.9 ? 'var(--danger)' : 'var(--muted)'}
      >
        {Math.round(load * 100)}%
      </text>
    </g>
  )
}
