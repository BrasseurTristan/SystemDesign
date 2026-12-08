import { Laptop } from 'lucide-react'
import type { IsoEdge, PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { cqrsNodes, cqrsSim } from './sims/cqrsSim'

const cfg = (model: string) => cqrsSim.edges({ placed: {}, settings: { model } })
const edges = [...new Map<string, IsoEdge>([...cfg('crud'), ...cfg('cqrs')].map((e) => [e.id, e])).values()]

const front = ['users', 'dash', 'api', 'e-users', 'e-dash', 'l-users', 'l-dash']
const single = [...front, 'db', 'e-db']
const split = [...front, 'store', 'read', 'e-store', 'e-read']
const full = [...split, 'proj', 'e-proj', 'e-read-proj']

const writeOne = (delay: number): PacketSpec => ({ path: ['users', 'api', 'db', 'api', 'users'], kind: 'req', returnKind: 'res', delay, dur: 2 })
const readOne = (delay: number, slow = false): PacketSpec => ({ path: ['dash', 'api', 'db', 'api', 'dash'], kind: slow ? 'err' : 'req', returnKind: slow ? 'err' : 'res', delay, dur: slow ? 3.2 : 2 })
const command = (delay: number): PacketSpec => ({ path: ['users', 'api', 'store'], kind: 'req', delay, dur: 1.2 })
const query = (delay: number): PacketSpec => ({ path: ['dash', 'api', 'read', 'api', 'dash'], kind: 'hit', delay, dur: 1.8 })
const project = (delay: number): PacketSpec => ({ path: ['store', 'proj', 'read'], kind: 'hs', delay, dur: 1.4 })

export const cqrs: Lesson = {
  id: 'cqrs',
  chapter: 'Architecture',
  chapterIndex: 6,
  title: 'CQRS et event sourcing',
  summary: 'Séparer la façon d’écrire de la façon de lire, et garder l’histoire complète plutôt que la dernière photo.',
  minutes: 15,
  level: 'Avancé',
  scene: {
    nodes: cqrsNodes,
    edges,
    labels: [
      { id: 'l-users', node: 'users', text: 'opérations', icon: Laptop, dy: 88 },
      { id: 'l-dash', node: 'dash', text: 'tableau de bord', icon: Laptop, dy: 88 },
    ],
  },
  objectives: [
    { text: 'Séparer commandes et requêtes', atStep: 2 },
    { text: 'Projections et cohérence à terme', atStep: 4 },
    { text: 'L’event sourcing', atStep: 6 },
    { text: 'Quand ne pas s’en servir', atStep: 7 },
  ],
  steps: [
    {
      short: 'Un modèle',
      title: 'Un seul modèle pour tout',
      badge: 'PROBLÈME',
      body: [
        'Les écritures sont petites et nombreuses : « débiter 12 € ». Les lectures du tableau de bord sont lourdes : dépenses par catégorie et par mois, sur des années.',
        'Avec les mêmes tables pour les deux, chaque affichage refait des jointures et des agrégats sur des millions de lignes, pendant que les écritures se battent pour les mêmes pages. Les index qui aident l’un ralentissent l’autre.',
      ],
      show: single,
      states: { db: { status: 'hot', badge: 'écritures + 6 jointures' } },
      packets: [writeOne(0), readOne(0.4, true), writeOne(0.9), writeOne(1.6)],
      metrics: [{ label: 'Tableau de bord', value: 800, unit: 'ms', tone: 'danger' }],
    },
    {
      short: 'CQRS',
      title: 'Séparer écriture et lecture',
      badge: 'CONCEPT',
      body: [
        '**CQRS** (Command Query Responsibility Segregation) : les **commandes** modifient l’état, les **requêtes** le lisent, et chacune a **son propre modèle**.',
        'Côté écriture, un modèle simple qui valide les règles métier. Côté lecture, des **vues dénormalisées**, une par écran, déjà calculées : lire, c’est un simple `SELECT` par clé.',
      ],
      show: split,
      packets: [command(0), query(0.5), command(1), query(1.5)],
      metrics: [{ label: 'Tableau de bord', value: 4, unit: 'ms', tone: 'success' }],
    },
    {
      short: 'Projections',
      title: 'Les projections',
      badge: 'CONCEPT',
      body: [
        'Une **projection** écoute chaque changement côté écriture et met à jour les vues : ajouter 12 € aux dépenses « Courses » de mars, mettre à jour le solde affiché.',
        'On peut en avoir autant qu’on veut : une vue pour le tableau de bord, un index de recherche, un entrepôt pour l’analyse. Chacune dans la base la mieux adaptée.',
      ],
      show: full,
      packets: [command(0), project(1.2), query(2)],
    },
    {
      short: 'Retard',
      title: 'Des vues un peu en retard',
      badge: 'À RETENIR',
      body: [
        'Les projections tournent en arrière-plan : la vue a **un léger retard** (200 ms dans cet exemple). L’écriture, elle, reste rapide. C’est une cohérence à terme.',
        'Piège classique : le client paie, rafraîchit… et ne voit pas encore son achat. Parade : renvoyer le résultat dans la réponse à la commande, ou attendre que la vue ait atteint la version écrite avant d’afficher.',
      ],
      show: full,
      states: { proj: { badge: 'en retard de 200 ms', status: 'warn' } },
      packets: [command(0), project(1.2), query(0.6), query(2.8)],
    },
    {
      short: 'Événements',
      title: 'L’event sourcing',
      badge: 'CONCEPT',
      body: [
        'Au lieu de stocker le solde et de l’écraser, on enregistre **chaque événement** : `Dépôt 50 €`, `Achat 12 €`, `Remboursement 12 €`. Le journal est **en ajout seul** : on n’efface et on ne modifie rien.',
        'L’état actuel se **déduit** en rejouant les événements. Pour les longs historiques, on garde des **instantanés** réguliers et on ne rejoue que la fin.',
      ],
      show: full,
      states: { store: { badge: 'journal en ajout seul', status: 'ok' } },
      labels: [{ id: 'l-events', node: 'store', text: 'Dépôt 50 € · Achat 12 € · Remboursement 12 €', tone: 'code', dx: 0, dy: -110 }],
      packets: [command(0), command(0.6), project(1.4)],
    },
    {
      short: 'Pourquoi',
      title: 'Ce que l’histoire complète permet',
      badge: 'ASTUCE',
      body: [
        '**Audit** : on sait exactement comment chaque solde a été atteint. **Voyage dans le temps** : l’état au 31 décembre, pour un litige. **Nouvelles vues** : une nouvelle projection rejoue tout le journal depuis le début.',
        'C’est naturel pour la finance, la logistique, les réservations : des domaines où l’on raisonne déjà en mouvements plutôt qu’en photos.',
      ],
      show: full,
      packets: [project(0), project(0.4), project(0.8), query(1.6)],
    },
    {
      short: 'Pièges',
      title: 'Ne pas en mettre partout',
      badge: 'PROBLÈME',
      body: [
        'Les événements sont immuables : quand leur format change, il faut gérer **plusieurs versions** pour toujours. Supprimer les données d’un client (RGPD) demande des techniques dédiées (chiffrer par client et jeter la clé).',
        'CQRS et event sourcing ajoutent des pièces et du retard. On les réserve au **cœur du domaine**, là où lectures et écritures diffèrent vraiment ou l’historique compte ; un CRUD suffit pour le reste. Avant d’y venir, une **vue matérialisée** ou des **réplicas en lecture** suffisent souvent.',
      ],
      show: full,
      packets: [command(0), project(1.2)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de conception.'],
      show: full,
      quiz: {
        question: 'Avec l’event sourcing, l’équipe veut un nouveau rapport « dépenses par commerçant » **depuis l’ouverture des comptes**. Comment faire ?',
        choices: [
          'Impossible : les anciennes données sont perdues',
          'Créer une nouvelle projection et rejouer tout le journal',
          'Demander aux clients de ressaisir leurs achats',
          'Modifier les anciens événements pour ajouter le commerçant',
        ],
        answer: 1,
        explanation:
          'Le journal contient chaque achat depuis le début : une nouvelle projection le relit et construit la vue, comme si elle avait toujours existé. Les événements ne se modifient jamais.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le portefeuille et son tableau de bord',
      badge: 'EXERCICE',
      body: [],
      sandbox: cqrsSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur CQRS et l’event sourcing.'],
      cheatsheet: {
        title: 'CQRS et event sourcing',
        sections: [
          {
            heading: 'CQRS',
            items: ['Commandes et requêtes, deux modèles.', 'Vues dénormalisées, une par écran.', 'Écriture et lecture mises à l’échelle séparément.'],
          },
          {
            heading: 'Projections',
            items: ['Suivent les changements, en arrière-plan.', 'Cohérence à terme : vues en retard.', 'Lire ses propres écritures : réponse ou version attendue.'],
          },
          {
            heading: 'Event sourcing',
            items: ['Journal d’événements en ajout seul.', 'État = rejouer les événements (+ instantanés).', 'Audit, voyage dans le temps, nouvelles vues.'],
          },
          {
            heading: 'Pièges',
            items: ['Versions d’événements à vie.', 'RGPD : chiffrement par client.', 'Réservé au cœur du domaine.'],
          },
        ],
        questions: [
          {
            q: 'Pourquoi séparer lecture et écriture ?',
            a: 'Parce qu’elles n’ont pas les mêmes besoins : des écritures petites qui valident des règles, des lectures lourdes et variées. Des vues précalculées rendent les lectures instantanées et se mettent à l’échelle à part, au prix d’un léger retard.',
          },
          {
            q: 'Event sourcing : avantages et inconvénients ?',
            a: 'Avantages : historique complet pour l’audit, état à n’importe quelle date, nouvelles vues en rejouant le journal. Inconvénients : versions d’événements à maintenir, complexité, suppression de données délicate, cohérence à terme des vues. Je le réserve aux domaines où l’historique a de la valeur.',
          },
        ],
      },
    },
  ],
}
