import { Club, Hand, Layers, Spade, Sigma } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'
import { rng } from '../../exercises/sandbox/rng'

// Hypothèses de l'exercice : un paquet de 52 cartes mélangé (graine fixe), 17 mains de 3 cartes.
const HANDS = 17
const CARDS_PER_HAND = 3
const DECK_SIZE = 52
const MAX_OPS = 2 // opérations élémentaires moyennes par carte distribuée
const DT = 0.5

/** Valeurs 1 (as) à 13 (roi), quatre couleurs. */
export function shuffledDeck(seed = 7): number[] {
  const cards: number[] = []
  for (let suit = 0; suit < 4; suit++) for (let v = 1; v <= 13; v++) cards.push(v)
  const rand = rng(seed)
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  return cards
}

/** Valeur d'une BlackJackCard : as = 1, figures = 10. */
const cardValue = (v: number) => (v > 10 ? 10 : v)

/** Score selon le Primer : le meilleur score ≤ 21, sinon le plus petit au-dessus. */
export function bestScore(values: number[]): number {
  let scores = [0]
  for (const v of values) {
    const next = scores.map((s) => s + cardValue(v))
    if (v === 1) next.push(...scores.map((s) => s + 11))
    scores = next
  }
  const under = scores.filter((s) => s <= 21)
  return under.length ? Math.max(...under) : Math.min(...scores)
}

export function scoreWith(ace: string, values: number[]): number {
  if (ace === 'both') return bestScore(values)
  const aceValue = ace === 'eleven' ? 11 : 1
  return values.reduce((sum, v) => sum + (v === 1 ? aceValue : cardValue(v)), 0)
}

export function simulateDeck(config: SimConfig): SimResult {
  const ace = config.settings.ace ?? 'one'
  const deal = config.settings.deal ?? 'pop0'
  const cards = shuffledDeck()
  const rand = rng(42)
  const dealtPositions = new Set<number>()
  let index = 0
  let ops = 0
  let dealt = 0
  let duplicates = 0
  let wrong = 0

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  for (let h = 0; h < HANDS; h++) {
    const hand: number[] = []
    for (let c = 0; c < CARDS_PER_HAND; c++) {
      let pos: number
      if (deal === 'random') {
        pos = Math.floor(rand() * DECK_SIZE)
        ops += 1
      } else {
        pos = index++
        // pop(0) décale toutes les cartes restantes d'une case.
        ops += deal === 'pop0' ? DECK_SIZE - pos : 1
      }
      if (dealtPositions.has(pos)) duplicates++
      dealtPositions.add(pos)
      hand.push(cards[pos])
      dealt++
    }
    const got = scoreWith(ace, hand)
    const expected = bestScore(hand)
    const bad = got !== expected
    if (bad) wrong++
    const t = h * DT
    events.push({ t, path: ['deck', 'card', 'hand'], kind: 'req', dur: 0.4 })
    events.push({ t: t + 0.25, path: ['hand', 'score'], kind: bad ? 'err' : 'res', dur: 0.25 })
    const avg = ops / dealt
    frames.push({
      t,
      load: { deck: Math.min(1.4, avg / 20), hand: 0.4, score: bad ? 1.2 : 0.4 },
      down: [],
      badges: {
        deck: { text: `${DECK_SIZE - (deal === 'random' ? 0 : index)} restantes`, status: avg > MAX_OPS ? 'hot' : 'ok' },
        hand: { text: hand.map(name).join(' '), status: duplicates ? 'warn' : 'ok' },
        score: { text: bad ? `${got} au lieu de ${expected}` : `${got}`, status: bad ? 'hot' : 'ok' },
      },
      metrics: { ops: avg, wrong, duplicates },
    })
  }

  const avgOps = ops / dealt
  const checks = [
    {
      label: 'Chaque main a le bon score',
      ok: wrong === 0,
      detail: wrong ? `${wrong} mains mal comptées` : 'l’as compte 1 ou 11, au mieux pour la main',
    },
    {
      label: 'Aucune carte distribuée deux fois',
      ok: duplicates === 0,
      detail: duplicates ? `${duplicates} cartes déjà sorties du paquet` : 'chaque carte sort une seule fois',
    },
    {
      label: `≤ ${MAX_OPS} opérations par carte distribuée`,
      ok: avgOps <= MAX_OPS,
      detail: `${avgOps.toFixed(1).replace('.', ',')} opérations en moyenne`,
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: HANDS * DT, frames, events, checks, pass, insight: deckInsight(ace, deal, pass) }
}

const name = (v: number) => (v === 1 ? 'A' : v === 11 ? 'V' : v === 12 ? 'D' : v === 13 ? 'R' : String(v))

function deckInsight(ace: string, deal: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! `deal_card()` lit la carte à `deal_index` et avance l’index : une opération, et chaque carte ne sort qu’une fois. `BlackJackHand` calcule tous les scores possibles (as à 1 ou 11) et garde le meilleur sans dépasser 21.'
  if (ace === 'one') return 'Un as compté 1 donne 11 à la main As + Roi, au lieu de 21. L’as vaut 1 **ou** 11 : la main doit essayer les deux.'
  if (ace === 'eleven') return 'Un as toujours compté 11 fait sauter des mains : As + 7 + 8 vaut 26 au lieu de 16. La main doit essayer les deux valeurs et garder la meilleure.'
  if (deal === 'pop0')
    return 'Les scores sont justes, mais `cards.pop(0)` décale toutes les cartes restantes : O(n) par carte. Un index qui avance (`deal_index`) lit la carte en O(1).'
  if (deal === 'random')
    return 'Tirer une position au hasard sans retirer la carte, c’est pouvoir donner deux fois la même. On mélange une fois (`shuffle()`), puis on distribue dans l’ordre.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const deckNodes: IsoNode[] = [
  { id: 'deck', shape: 'block', at: [-10, 0], icon: Layers, title: 'Deck (paquet)', subtitle: 'deal_card()' },
  { id: 'card', shape: 'block', at: [-3, 0], icon: Spade, title: 'BlackJackCard', subtitle: 'value' },
  { id: 'hand', shape: 'block', at: [4, 0], icon: Hand, title: 'BlackJackHand', subtitle: 'cards' },
  { id: 'score', shape: 'block', at: [11, 0], icon: Sigma, title: 'Score', subtitle: 'score()' },
]

export const deckEdges: IsoEdge[] = [
  { id: 'e-deck', from: 'deck', to: 'card', arrow: 'end' },
  { id: 'e-card', from: 'card', to: 'hand', arrow: 'end' },
  { id: 'e-score', from: 'hand', to: 'score', arrow: 'end' },
]

export const deckSandbox: SandboxScenario = {
  id: 'ood-deck-of-cards',
  title: 'Construis-le : la table de blackjack',
  situation: [
    'Dans l’exercice, on mélange un paquet de **52 cartes** et on distribue **17 mains de 3 cartes**.',
    'Deux choix de conception : comment `BlackJackHand` compte l’as, et comment `Deck` distribue une carte. On compte les **opérations élémentaires** (lire une case, décaler une case) d’après la complexité des listes Python.',
  ],
  goal: `Toutes les mains bien comptées, aucune carte donnée deux fois, ≤ ${MAX_OPS} opérations par carte.`,
  fixedNodes: deckNodes,
  labels: [{ id: 'l-deck', node: 'deck', text: '52 cartes', icon: Club, dy: 80 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'ace',
      label: 'Valeur de l’as dans la main',
      default: 'one',
      options: [
        { value: 'one', label: 'Toujours 1' },
        { value: 'eleven', label: 'Toujours 11' },
        { value: 'both', label: '1 ou 11 : meilleur score possible', hint: '`possible_scores()` puis le meilleur ≤ 21.' },
      ],
    },
    {
      id: 'deal',
      label: 'deal_card()',
      default: 'pop0',
      options: [
        { value: 'pop0', label: 'cards.pop(0)', hint: 'Retire la première carte de la liste.' },
        { value: 'index', label: 'cards[deal_index], puis deal_index += 1' },
        { value: 'random', label: 'Une carte au hasard dans cards', hint: 'Sans la retirer du paquet.' },
      ],
    },
  ],
  edges: () => deckEdges,
  metrics: [
    { key: 'ops', label: 'Ops par carte', unit: '', danger: (v) => v > MAX_OPS },
    { key: 'wrong', label: 'Mains mal comptées', unit: '', danger: (v) => v > 0 },
    { key: 'duplicates', label: 'Cartes en double', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateDeck,
  speed: 1,
  hints: ['Combien vaut As + Roi ? Et As + 7 + 8 ?', 'Que coûte `pop(0)` sur une liste Python ?'],
}
