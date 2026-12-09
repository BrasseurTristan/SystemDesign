import { Club, Hand, Layers, Shapes, Spade, Sigma } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { IsoEdge, IsoNode, PacketSpec } from '../iso/types'
import { deckSandbox } from './sims/deckSim'

const nodes: IsoNode[] = [
  { id: 'suit', shape: 'block', at: [-11, -4], icon: Club, title: 'Suit (couleur)', subtitle: 'Enum' },
  { id: 'card', shape: 'block', at: [-3, -4], icon: Shapes, title: 'Card (carte)', subtitle: 'abstraite' },
  { id: 'bjcard', shape: 'block', at: [-3, 4], icon: Spade, title: 'BlackJackCard', subtitle: 'as · figures' },
  { id: 'deck', shape: 'block', at: [6, -4], icon: Layers, title: 'Deck (paquet)', subtitle: 'deal_index' },
  { id: 'hand', shape: 'block', at: [6, 4], icon: Hand, title: 'Hand (main)', subtitle: 'cards' },
  { id: 'bjhand', shape: 'block', at: [13, 4], icon: Sigma, title: 'BlackJackHand', subtitle: 'score()' },
]

const edges: IsoEdge[] = [
  { id: 'e-suit', from: 'card', to: 'suit', arrow: 'end' },
  { id: 'e-bjcard', from: 'bjcard', to: 'card', style: 'dashed', arrow: 'end' },
  { id: 'e-deck', from: 'deck', to: 'card', arrow: 'end' },
  { id: 'e-hand', from: 'hand', to: 'card', arrow: 'end' },
  { id: 'e-bjhand', from: 'bjhand', to: 'hand', style: 'dashed', arrow: 'end' },
]

const cards = ['suit', 'card', 'e-suit']
const withBj = [...cards, 'bjcard', 'e-bjcard']
const all = [...withBj, 'deck', 'e-deck', 'hand', 'e-hand', 'bjhand', 'e-bjhand']

const deal = (delay: number): PacketSpec => ({ path: ['deck', 'card', 'hand'], kind: 'req', delay, dur: 1.4 })
const score = (delay: number): PacketSpec => ({ path: ['bjhand', 'hand', 'card', 'hand', 'bjhand'], kind: 'req', returnKind: 'res', delay, dur: 2 })

export const oodDeckOfCards: Lesson = {
  id: 'ood-deck-of-cards',
  chapter: 'Object-oriented design',
  chapterIndex: 10,
  title: 'Concevoir un jeu de cartes',
  summary: 'Un paquet générique, puis le blackjack : Enum, abstract class (classe abstraite), héritage et composition.',
  minutes: 10,
  level: 'Débutant',
  scene: { nodes, edges, labels: [] },
  objectives: [
    { text: 'Clarifier les besoins avant de dessiner des classes', atStep: 0 },
    { text: 'Spécialiser une classe abstraite', atStep: 3 },
    { text: 'Distribuer en O(1)', atStep: 5 },
    { text: 'Choisir entre héritage et composition', atStep: 6 },
  ],
  steps: [
    {
      short: 'Besoins',
      title: 'Clarifier avant de coder',
      badge: 'PROBLÈME',
      body: [
        'L’exercice d’**object-oriented design** (conception orientée objet) commence par des questions, comme la section « Constraints and assumptions » du System Design Primer. Un paquet générique, pour le poker comme pour le blackjack ? Oui : on conçoit un paquet **générique**, puis on l’étend au blackjack.',
        'Le paquet a **52 cartes** (2 à 10, valet, dame, roi, as) en **4 couleurs**. Et on suppose que les entrées sont valides : pas besoin de tout vérifier.',
      ],
      show: ['card'],
      labels: [{ id: 'l-52', node: 'card', text: '52 cartes · 4 couleurs', tone: 'note', dy: 90 }],
    },
    {
      short: 'Suit',
      title: 'La couleur est une Enum',
      badge: 'CONCEPT',
      body: [
        'Il n’y a que quatre couleurs, et elles ne changent jamais. Le Primer en fait une **Enum** (énumération) : `class Suit(Enum)` avec `HEART`, `DIAMOND`, `CLUBS` et `SPADE`.',
        'Une Enum, c’est un ensemble fini de noms liés à des valeurs. Le code ne peut pas inventer une cinquième couleur par une faute de frappe, comme avec une simple chaîne.',
      ],
      show: cards,
      focus: ['suit'],
      labels: [{ id: 'l-suit', node: 'suit', text: 'HEART · DIAMOND · CLUBS · SPADE', tone: 'code', dy: -100 }],
    },
    {
      short: 'Card',
      title: 'Card : une classe abstraite',
      badge: 'CONCEPT',
      body: [
        'Une carte a une **valeur**, une **couleur** et un drapeau `is_available` (encore dans le paquet ou non). Mais ce que « vaut » une carte dépend du jeu : un roi vaut 10 au blackjack, pas forcément ailleurs.',
        'Le Primer fait donc de `Card` une **abstract class** (classe abstraite), avec `metaclass=ABCMeta` et une propriété `value` marquée `@abstractmethod`. On ne peut pas créer une `Card` tant qu’une sous-classe n’a pas défini `value`.',
      ],
      show: cards,
      focus: ['card'],
      labels: [{ id: 'l-card', node: 'card', text: 'Card(value, suit)', tone: 'code', dy: -100 }],
    },
    {
      short: 'BlackJackCard',
      title: 'Spécialiser : la carte de blackjack',
      badge: 'CONCEPT',
      body: [
        '`BlackJackCard` hérite de `Card` et donne les règles du blackjack. Au blackjack, les figures valent 10 et l’as vaut 1 ou 11. Le Primer stocke la valeur brute de 1 à 13 : `is_ace()` teste 1, `is_face_card()` teste 11 à 13 (valet, dame, roi), et `value` renvoie alors 10.',
        'Le setter vérifie la plage : hors de 1 à 13, il lève une `ValueError`. La carte, elle, renvoie 1 pour l’as : choisir entre 1 et 11 dépend des autres cartes, donc c’est le travail de la **main**.',
      ],
      show: withBj,
      focus: ['bjcard'],
      labels: [
        { id: 'l-ace', node: 'bjcard', text: 'is_ace() → value == 1', tone: 'code', dy: -100 },
        { id: 'l-face', node: 'bjcard', text: 'is_face_card() → 10', tone: 'code', dy: 90 },
      ],
    },
    {
      short: 'Hand',
      title: 'La main et ses scores possibles',
      badge: 'CONCEPT',
      body: [
        '`Hand` contient une liste de cartes : `add_card(card)` l’allonge, et `score()` additionne les valeurs. `BlackJackHand` hérite de `Hand` et redéfinit `score()`.',
        'Elle part de `possible_scores()`, tous les totaux en comptant chaque as à 1 ou à 11 (le Primer la laisse à écrire). Puis `score()` garde **le plus grand score ≤ 21** ; s’il n’y en a aucun, le plus petit au-dessus. As + Roi vaut ainsi 21, et As + 7 + 8 vaut 16, pas 26.',
      ],
      show: all,
      focus: ['hand', 'bjhand'],
      labels: [{ id: 'l-score', node: 'bjhand', text: 'score() → meilleur ≤ 21', tone: 'code', dy: -100 }],
      packets: [score(0)],
    },
    {
      short: 'Deck',
      title: 'Le paquet : distribuer et mélanger',
      badge: 'CONCEPT',
      body: [
        '`Deck` garde la liste des cartes et un **index de distribution**, `deal_index`. `deal_card()` lit `cards[deal_index]`, marque la carte `is_available = False` et avance l’index. Paquet vide : `IndexError`, et la méthode renvoie `None`.',
        'Lire une case d’une liste Python coûte **O(1)**. Retirer la première avec `pop(0)` coûte **O(n)** : tout le reste de la liste est décalé. Pour `shuffle()`, laissé vide dans le Primer, `random.shuffle()` mélange la liste **en place**. `remaining_cards()` vaut `len(cards) - deal_index`.',
      ],
      show: all,
      focus: ['deck'],
      labels: [{ id: 'l-deal', node: 'deck', text: 'deal_card() → cards[deal_index]', tone: 'code', dy: -100 }],
      packets: [deal(0), deal(1.6)],
    },
    {
      short: 'Héritage',
      title: 'Héritage ou composition ?',
      badge: 'À RETENIR',
      body: [
        'Sur le schéma, les **pointillés** sont de l’**inheritance** (héritage) : une `BlackJackCard` *est une* `Card`, une `BlackJackHand` *est une* `Hand`. On spécialise un comportement (`value`, `score()`) sans toucher au reste.',
        'Les **traits pleins** sont de la **composition** : un `Deck` et une `Hand` *ont des* cartes ; une carte *a une* couleur. On n’hérite pas d’une liste de cartes pour faire un paquet : on la contient. Règle simple : « est un » → héritage, « a un » → composition.',
      ],
      show: all,
      states: { bjcard: { badge: 'est une Card' }, deck: { badge: 'a des Card' } },
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une main de blackjack.'],
      show: all,
      quiz: {
        question: 'Où places-tu le choix « l’as vaut 1 ou 11 » ?',
        choices: [
          'Dans Suit, car l’as existe dans chaque couleur',
          'Dans Card, la classe de base',
          'Dans BlackJackHand, qui voit toutes les cartes de la main',
          'Dans Deck, au moment de distribuer',
        ],
        answer: 2,
        explanation:
          'La bonne valeur de l’as dépend des autres cartes : As + Roi veut 11, As + 7 + 8 veut 1. Seule la main les voit toutes. La carte reste générique, et le paquet ne connaît pas les règles du jeu.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : la table de blackjack',
      badge: 'EXERCICE',
      body: [],
      sandbox: deckSandbox,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel pour concevoir un jeu de cartes.'],
      cheatsheet: {
        title: 'Concevoir un jeu de cartes',
        sections: [
          {
            heading: 'Classes',
            items: [
              '`Suit` : Enum (énumération) à 4 valeurs.',
              '`Card` : abstract class (classe abstraite), `value` abstraite.',
              '`BlackJackCard` : figures = 10, as = 1 (1 à 13 sinon `ValueError`).',
              '`Hand` / `BlackJackHand` : `score()` redéfini.',
              '`Deck` : `deal_card()`, `shuffle()`, `remaining_cards()`.',
            ],
          },
          {
            heading: 'Méthodes clés',
            items: ['`deal_card()` : `cards[deal_index]`, O(1).', '`pop(0)` serait O(n).', '`random.shuffle()` : mélange en place.', '`score()` : meilleur score ≤ 21, sinon le plus petit au-dessus.'],
          },
          {
            heading: 'Inheritance (héritage) ou composition',
            items: ['« est un » → héritage (BlackJackCard → Card).', '« a un » → composition (Deck → cartes).'],
          },
          {
            heading: 'Questions à poser',
            items: ['Paquet générique ou un seul jeu ?', '52 cartes, 4 couleurs, sans joker ?', 'Faut-il valider les entrées ?'],
          },
          {
            heading: 'Extensions',
            items: ['Plusieurs paquets mélangés ensemble.', 'Un autre jeu : nouvelle sous-classe de Card et de Hand.', 'Jokers : nouvelle valeur, sans toucher au blackjack.'],
          },
        ],
        questions: [
          {
            q: 'Pourquoi Card est-elle abstraite ?',
            a: 'La valeur d’une carte dépend du jeu. `Card` porte ce qui est commun (valeur brute, couleur, disponibilité) et laisse chaque jeu définir `value`. Ajouter un jeu, c’est ajouter une sous-classe, sans modifier les autres.',
          },
          {
            q: 'Comment calcules-tu le score d’une main avec plusieurs as ?',
            a: 'Je génère les scores possibles, chaque as comptant 1 ou 11, puis je garde le plus grand qui ne dépasse pas 21 ; s’il n’y en a pas, le plus petit au-dessus. C’est la main qui décide, car elle voit toutes les cartes.',
          },
          {
            q: 'Comment distribues-tu une carte efficacement ?',
            a: 'Je mélange une fois, puis un index avance dans la liste : O(1) par carte, et chaque carte ne sort qu’une fois. Retirer la première carte avec `pop(0)` décalerait toute la liste, en O(n).',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : coder le jeu de cartes',
      badge: 'PRATIQUE',
      body: ['Tu codes `Card`, `BlackJackCard`, les mains et le paquet en Python, et des tests vérifient les scores avec les as. Puis tu distribues avec `pop(0)` pour voir le coût du décalage.'],
      practice: {
        goal: 'Tu vois les 10 tests passer, puis la distribution de 260 000 cartes passer de quelques millisecondes à plusieurs secondes avec `pop(0)`.',
        needs: ['python3'],
        minutes: 25,
        steps: [
          { text: 'Va dans le dossier des exercices et lance les tests sur le squelette `deck_of_cards.py`. Seule l’Enum `Suit` est écrite : les 10 tests sont en erreur.', code: 'cd lab/ood\npython3 -m unittest test_deck_of_cards -v' },
          { text: 'Ouvre `deck_of_cards.py`. Rends `Card` abstraite : `@abstractmethod` sous `@property` pour `value`, et de même pour le setter. Écris `BlackJackCard` : son setter range la valeur brute dans `_value` ou lève `ValueError`. Les 3 tests de `TestCards` doivent passer.', code: 'python3 -m unittest test_deck_of_cards -v' },
          { text: 'Écris `Hand`, puis `BlackJackHand`. `possible_scores()` : chaque as double le nombre de totaux possibles (1 ou 11). `score()` garde le plus grand total ≤ 21, sinon le plus petit au-dessus.', code: 'python3 -m unittest test_deck_of_cards -v' },
          { text: 'Écris `Deck` : `deal_card()` lit `cards[deal_index]` et avance l’index ; `shuffle()` appelle `random.shuffle`. Relance jusqu’à `OK`.', code: 'python3 -m unittest test_deck_of_cards -v' },
          { text: 'Casse exprès : remplace ta méthode `deal_card` par celle-ci, qui retire la première carte de la liste.', code: '    def deal_card(self):\n        if not self.cards:\n            return None\n        card = self.cards.pop(0)\n        card.is_available = False\n        return card' },
          { text: 'Relance les tests, puis remets ta version.', code: 'python3 -m unittest test_deck_of_cards -v' },
        ],
        check: [
          'Avec le squelette : `FAILED (errors=10)`.',
          'Avec ton code : `Ran 10 tests in …` puis `OK` (0,09 s lors du test).',
          'Avec `pop(0)` : `FAILED (failures=2)`. `test_complexite` dépasse 1 s (environ 4 s lors du test), et `test_deal_card` affiche `51 != 52` : la carte a quitté la liste.',
        ],
        more: [
          'Mélange 6 paquets ensemble, comme au casino, et écris le test qui vérifie que chaque carte sort 6 fois.',
          'Ajoute un joker : une sous-classe de `Card`, sans toucher à `BlackJackCard`. Que doit valoir sa propriété `value` ?',
        ],
      },
    },
  ],
}
