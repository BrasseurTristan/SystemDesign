import type { LucideIcon } from 'lucide-react'
import type { IsoEdge, IsoLabel, IsoNode, NodeColor, NodeShape, PacketKind } from '../../iso/types'

export interface PieceType {
  id: string
  name: string
  icon: LucideIcon
  color: NodeColor
  shape: NodeShape
  count: number
  title?: string
  subtitle?: string
}

export interface Slot {
  id: string
  at: [number, number]
  accepts: string[]
  /** Pièce imposée, non déplaçable. */
  fixed?: { piece: string; title?: string; subtitle?: string; color?: NodeColor; icon?: LucideIcon }
}

export interface Setting {
  id: string
  label: string
  options: { value: string; label: string; hint?: string }[]
  default: string
}

export interface SimConfig {
  /** slotId → type de pièce */
  placed: Record<string, string>
  settings: Record<string, string>
}

export interface SimFrame {
  t: number
  metrics: Record<string, number>
  /** Charge par nœud (0..1+). */
  load: Record<string, number>
  down: string[]
  /** Nœuds absents à cet instant (ex. serveurs pas encore créés). */
  hidden?: string[]
  /** Pastilles par nœud (ex. « démarrage… »). */
  badges?: Record<string, { text: string; status?: 'ok' | 'warn' | 'hot' }>
}

export interface SimEvent {
  t: number
  path: string[]
  kind: PacketKind
  dur: number
  stopAt?: number
}

export interface SimCheck {
  label: string
  ok: boolean
  detail: string
}

export interface SimResult {
  duration: number
  frames: SimFrame[]
  events: SimEvent[]
  checks: SimCheck[]
  pass: boolean
  /** Explication du résultat (pourquoi ça casse / pourquoi ça tient). */
  insight: string
}

export interface SandboxScenario {
  id: string
  title: string
  situation: string[]
  goal: string
  fixedNodes: IsoNode[]
  slots: Slot[]
  pieces: PieceType[]
  settings: Setting[]
  labels?: IsoLabel[]
  edges: (config: SimConfig) => IsoEdge[]
  metrics: { key: string; label: string; unit: string; danger?: (v: number) => boolean }[]
  simulate: (config: SimConfig) => SimResult
  /** Vitesse de lecture (× temps réel). */
  speed: number
  /** Affichage de l'horloge simulée (par défaut « t = 12.3 s / 30 s »). */
  timeLabel?: (t: number, duration: number) => string
  hints: string[]
}
