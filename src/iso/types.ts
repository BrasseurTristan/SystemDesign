import type { LucideIcon } from 'lucide-react'

/** Coordonnées isométriques : x, y au sol (en unités de grille), z en hauteur. */
export type IsoPoint = [number, number] | [number, number, number]

export type NodeShape = 'block' | 'cylinder' | 'laptop' | 'slab' | 'ghost'
export type NodeColor = 'amber' | 'sky' | 'lilac' | 'mint' | 'rose' | 'stone' | 'peach'

export interface IsoNode {
  id: string
  shape: NodeShape
  at: [number, number]
  /** Demi-largeur de l'empreinte au sol (unités). */
  size?: number
  /** Hauteur (unités). */
  height?: number
  color?: NodeColor
  title?: string
  subtitle?: string
  icon?: LucideIcon
}

/** État d'un nœud propre à une étape. */
export interface NodeState {
  status?: 'ok' | 'hot' | 'down' | 'warn'
  /** Petite pastille au-dessus du nœud, ex. « 130 % ». */
  badge?: string
  title?: string
  subtitle?: string
  /** Facteur d'échelle (scale up). */
  scale?: number
  /** Jauge de charge 0..1+ affichée sous le nœud. */
  load?: number
}

export interface IsoEdge {
  id: string
  from: string
  to: string
  /** Points intermédiaires au sol, pour des tracés en L. */
  via?: [number, number][]
  style?: 'solid' | 'dashed'
  arrow?: 'end' | 'start' | 'both' | 'none'
}

export type LabelTone = 'default' | 'note' | 'code' | 'danger' | 'success'

export interface IsoLabel {
  id: string
  text: string
  /** Ancré à un nœud (avec décalage écran en px) ou à un point iso. */
  node?: string
  at?: IsoPoint
  dx?: number
  dy?: number
  icon?: LucideIcon
  tone?: LabelTone
}

export type PacketKind = 'req' | 'res' | 'hs' | 'err' | 'hit'

export interface PacketSpec {
  /** Suite de nœuds traversés, ex. ['client','dns','client']. */
  path: string[]
  kind?: PacketKind
  /** Départ (s) dans la boucle de l'étape. */
  delay?: number
  /** Durée totale du trajet (s). Par défaut proportionnelle à la longueur. */
  dur?: number
  /** Le paquet change de couleur au retour (requête → réponse). */
  returnKind?: PacketKind
  /** Le paquet s'arrête en chemin (0..1) — ex. requête perdue. */
  stopAt?: number
}

export interface Scene {
  nodes: IsoNode[]
  edges: IsoEdge[]
  labels: IsoLabel[]
}
