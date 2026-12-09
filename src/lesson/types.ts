import type { IsoLabel, NodeState, PacketSpec, Scene } from '../iso/types'
import type { SandboxScenario } from '../exercises/sandbox/types'

export type Level = 'Débutant' | 'Intermédiaire' | 'Avancé'

export interface Metric {
  label: string
  value: number
  unit?: string
  /** Mise en avant (total). */
  highlight?: boolean
  tone?: 'default' | 'danger' | 'success' | 'warn'
  decimals?: number
}

export interface Quiz {
  question: string
  choices: string[]
  answer: number
  explanation: string
}

export interface CheatSheet {
  title: string
  sections: { heading: string; items: string[] }[]
  /** Questions d'entretien types, avec l'idée de réponse. */
  questions: { q: string; a: string }[]
}

/** Exercice à faire sur sa machine, le plus souvent dans le labo Docker (dossier lab/). */
export interface Practice {
  /** Ce que tu vas observer de tes yeux. */
  goal: string
  /** Ce qu'il faut lancer : « labo », « k6 », un profil (« monitoring »…) ou un outil (ffmpeg, dig…). */
  needs: string[]
  minutes: number
  /** Les étapes, chacune avec sa commande éventuelle (à copier telle quelle). */
  steps: { text: string; code?: string }[]
  /** Comment vérifier que ça a marché : le résultat attendu. */
  check: string[]
  /** Pour aller plus loin, sans corrigé. */
  more?: string[]
}

export interface Step {
  /** Libellé court dans la frise. */
  short: string
  title: string
  badge?: 'PROBLÈME' | 'ASTUCE' | 'CONCEPT' | 'À RETENIR' | 'EXERCICE' | 'QUIZ' | 'PRATIQUE'
  /** Paragraphes ; **gras** et `code` sont reconnus. */
  body: string[]
  show?: string[]
  states?: Record<string, NodeState>
  focus?: string[]
  labels?: IsoLabel[]
  packets?: PacketSpec[]
  /** Durée de la boucle d'animation (s). */
  loop?: number
  metrics?: Metric[]
  quiz?: Quiz
  sandbox?: SandboxScenario
  cheatsheet?: CheatSheet
  practice?: Practice
}

export interface Lesson {
  id: string
  chapter: string
  chapterIndex: number
  title: string
  summary: string
  minutes: number
  level: Level
  scene: Scene
  objectives: { text: string; atStep: number }[]
  steps: Step[]
}

export interface LessonStub {
  id: string
  chapter: string
  title: string
  summary: string
  soon: true
}
