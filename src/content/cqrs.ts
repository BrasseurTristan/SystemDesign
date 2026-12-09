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
  chapter: 'Architecture & sécurité',
  chapterIndex: 5,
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
    { text: 'Séparer commands et queries', atStep: 2 },
    { text: 'Projections et eventual consistency', atStep: 4 },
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
        'Avec les mêmes tables pour les deux, chaque affichage refait des **joins** (jointures) et des agrégats sur des millions de lignes, pendant que les écritures se battent pour les mêmes pages. Les index qui aident l’un ralentissent l’autre.',
      ],
      show: single,
      states: { db: { status: 'hot', badge: 'écritures + 6 joins' } },
      packets: [writeOne(0), readOne(0.4, true), writeOne(0.9), writeOne(1.6)],
      metrics: [{ label: 'Tableau de bord', value: 800, unit: 'ms', tone: 'danger' }],
    },
    {
      short: 'CQRS',
      title: 'Séparer écriture et lecture',
      badge: 'CONCEPT',
      body: [
        '**CQRS** (Command Query Responsibility Segregation) : les **commands** (commandes) modifient l’état, les **queries** (requêtes) le lisent, et chacune a **son propre modèle**.',
        'Côté écriture, un **write model** (modèle d’écriture) simple qui valide les règles métier. Côté lecture, un **read model** (modèle de lecture) : des **denormalized views** (vues dénormalisées), une par écran, déjà calculées : lire, c’est un simple `SELECT` par clé.',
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
        'On peut en avoir autant qu’on veut : une vue pour le tableau de bord, un **search index** (index de recherche), un **data warehouse** (entrepôt de données) pour l’analyse. Chacune dans la base la mieux adaptée.',
      ],
      show: full,
      packets: [command(0), project(1.2), query(2)],
    },
    {
      short: 'Retard',
      title: 'Des vues un peu en retard',
      badge: 'À RETENIR',
      body: [
        'Les projections tournent en arrière-plan : la vue a **un léger retard** (200 ms dans cet exemple). L’écriture, elle, reste rapide. C’est une **eventual consistency** (cohérence à terme).',
        'Piège classique : le client paie, rafraîchit… et ne voit pas encore son achat. Parade : renvoyer le résultat dans la réponse à la commande, ou attendre que la vue ait atteint la version écrite avant d’afficher. On parle de **read-your-writes** (lire ses propres écritures).',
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
        'Au lieu de stocker le solde et de l’écraser, on enregistre **chaque événement** : `Dépôt 50 €`, `Achat 12 €`, `Remboursement 12 €`. C’est un **append-only log** (journal en ajout seul) : on n’efface et on ne modifie rien.',
        'L’état actuel se **déduit** en rejouant les événements. Pour les longs historiques, on garde des **snapshots** (instantanés) réguliers et on ne rejoue que la fin.',
      ],
      show: full,
      states: { store: { badge: 'append-only log', status: 'ok' } },
      labels: [{ id: 'l-events', node: 'store', text: 'Dépôt 50 € · Achat 12 € · Remboursement 12 €', tone: 'code', dx: 0, dy: -110 }],
      packets: [command(0), command(0.6), project(1.4)],
    },
    {
      short: 'Pourquoi',
      title: 'Ce que l’histoire complète permet',
      badge: 'ASTUCE',
      body: [
        '**Audit** : on sait exactement comment chaque solde a été atteint. **Time travel** (voyage dans le temps) : l’état au 31 décembre, pour un litige. **Nouvelles vues** : une nouvelle projection rejoue tout le log depuis le début.',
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
        'Les événements sont immuables : quand leur format change, il faut gérer **plusieurs versions** pour toujours. Supprimer les données d’un client (RGPD) demande des techniques dédiées, comme le **crypto-shredding** (chiffrer par client et jeter la clé).',
        'CQRS et event sourcing ajoutent des pièces et du retard. On les réserve au **cœur du domaine**, là où lectures et écritures diffèrent vraiment ou l’historique compte ; un CRUD suffit pour le reste. Avant d’y venir, une **materialized view** (vue matérialisée) ou des **read replicas** (réplicas en lecture) suffisent souvent.',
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
          'Créer une nouvelle projection et rejouer tout le log',
          'Demander aux clients de ressaisir leurs achats',
          'Modifier les anciens événements pour ajouter le commerçant',
        ],
        answer: 1,
        explanation:
          'Le log contient chaque achat depuis le début : une nouvelle projection le relit et construit la vue, comme si elle avait toujours existé. Les événements ne se modifient jamais.',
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
            items: ['**Commands** (commandes) et **queries** (requêtes), deux modèles : write model et read model.', '**Denormalized views** (vues dénormalisées), une par écran.', 'Écriture et lecture mises à l’échelle séparément.'],
          },
          {
            heading: 'Projections',
            items: ['Suivent les changements, en arrière-plan.', '**Eventual consistency** (cohérence à terme) : vues en retard.', '**Read-your-writes** (lire ses propres écritures) : réponse ou version attendue.'],
          },
          {
            heading: 'Event sourcing',
            items: ['**Event log** (journal d’événements) en append-only (ajout seul).', 'État = rejouer les événements (+ **snapshots**, instantanés).', 'Audit, **time travel** (voyage dans le temps), nouvelles vues.'],
          },
          {
            heading: 'Pièges',
            items: ['Versions d’événements à vie.', 'RGPD : **crypto-shredding** (chiffrement par client).', 'Réservé au cœur du domaine.'],
          },
        ],
        questions: [
          {
            q: 'Pourquoi séparer lecture et écriture ?',
            a: 'Parce qu’elles n’ont pas les mêmes besoins : des écritures petites qui valident des règles, des lectures lourdes et variées. Des vues précalculées rendent les lectures instantanées et se mettent à l’échelle à part, au prix d’un léger retard.',
          },
          {
            q: 'Event sourcing : avantages et inconvénients ?',
            a: 'Avantages : historique complet pour l’audit, état à n’importe quelle date, nouvelles vues en rejouant le log. Inconvénients : versions d’événements à maintenir, complexité, suppression de données délicate, eventual consistency des vues. Je le réserve aux domaines où l’historique a de la valeur.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : un read model dans PostgreSQL',
      badge: 'PRATIQUE',
      body: ['Tu remplis un log d’événements de 2 millions d’achats, tu chronomètres le tableau de bord, puis tu lui donnes un read model et tu observes son retard.'],
      practice: {
        goal: 'Voir la même query passer de plusieurs centaines de millisecondes à quelques millisecondes grâce à un read model, constater que ce read model a du retard sur le write model, et calculer un état passé en rejouant les événements.',
        needs: ['labo'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: 'Crée le write model : un append-only log d’opérations, sans autre index que la clé, rempli de 2 millions d’achats répartis sur 1 000 comptes et 700 jours (une dizaine de secondes).',
            code: `docker compose exec -T db psql -U lab <<'SQL'
CREATE TABLE operations (id bigserial PRIMARY KEY, compte int NOT NULL, type text NOT NULL, categorie text NOT NULL, montant int NOT NULL, at timestamptz NOT NULL);
INSERT INTO operations (compte, type, categorie, montant, at)
SELECT 1 + i % 1000, 'achat', (ARRAY['courses', 'loisirs', 'transport', 'logement', 'santé'])[1 + (i / 1000) % 5],
       100 + (i * 7919::bigint) % 9900, timestamptz '2025-01-01' + (i / 7 % 700) * interval '1 day'
FROM generate_series(1, 2000000) AS i;
SQL`,
          },
          {
            text: 'Le tableau de bord du compte 42, calculé sur le write model : dépenses par catégorie et par mois depuis septembre 2026. Note le `Time`.',
            code: `docker compose exec -T db psql -U lab <<'SQL'
\\timing on
SELECT categorie, to_char(date_trunc('month', at), 'YYYY-MM') AS mois, sum(montant) / 100 AS euros
FROM operations WHERE compte = 42 AND at >= '2026-09-01' GROUP BY 1, 2 ORDER BY 2, 1;
SQL`,
          },
          {
            text: 'Construis le read model : une denormalized view déjà agrégée par compte, catégorie et mois (ici une materialized view), indexée pour cet écran. Puis relis le même tableau de bord.',
            code: `docker compose exec -T db psql -U lab <<'SQL'
\\timing on
CREATE MATERIALIZED VIEW depenses_par_mois AS
  SELECT compte, categorie, to_char(date_trunc('month', at), 'YYYY-MM') AS mois, sum(montant) AS centimes
  FROM operations WHERE type = 'achat' GROUP BY 1, 2, 3;
CREATE INDEX ON depenses_par_mois (compte, mois);
SELECT categorie, mois, centimes / 100 AS euros FROM depenses_par_mois WHERE compte = 42 AND mois >= '2026-09' ORDER BY 2, 1;
SQL`,
          },
          {
            text: 'Une command : le compte 42 achète pour 120 € de courses le 15 novembre 2026. Compare aussitôt le read model et le write model.',
            code: `docker compose exec -T db psql -U lab <<'SQL'
INSERT INTO operations (compte, type, categorie, montant, at) VALUES (42, 'achat', 'courses', 12000, '2026-11-15');
SELECT centimes / 100 AS read_model FROM depenses_par_mois WHERE compte = 42 AND categorie = 'courses' AND mois = '2026-11';
SELECT sum(montant) / 100 AS write_model FROM operations WHERE compte = 42 AND categorie = 'courses' AND at >= '2026-11-01' AND at < '2026-12-01';
SQL`,
          },
          {
            text: 'Fais tourner la projection, ici en recalculant toute la vue, puis relis le read model.',
            code: `docker compose exec -T db psql -U lab <<'SQL'
\\timing on
REFRESH MATERIALIZED VIEW depenses_par_mois;
SELECT centimes / 100 AS read_model FROM depenses_par_mois WHERE compte = 42 AND categorie = 'courses' AND mois = '2026-11';
SQL`,
          },
          {
            text: 'Le time travel : combien le compte 42 avait-il dépensé au 31 décembre 2025 ? Il suffit de rejouer les événements jusqu’à cette date.',
            code: `docker compose exec db psql -U lab -c "SELECT sum(montant) / 100 AS euros FROM operations WHERE compte = 42 AND at < '2026-01-01';"`,
          },
        ],
        check: [
          'Sur le write model, le tableau de bord (15 lignes) prend **plusieurs centaines de millisecondes** (de 200 à 400 ms observées).',
          'Sur le read model, les mêmes 15 lignes arrivent en **quelques millisecondes** (2 à 3 ms observées), environ 100 fois plus vite.',
          'Juste après l’achat, le read model affiche encore **712** € de courses en novembre, le write model **832** € : l’eventual consistency.',
          'Après le `REFRESH` (quelques secondes pour 2 millions d’événements), le read model affiche **832** €. Au 31 décembre 2025, le compte 42 avait dépensé **53 918** €.',
        ],
        more: [
          'Le `REFRESH` recalcule tout. Écris plutôt une projection incrémentale : une table `depenses_par_mois_v2` mise à jour par `INSERT … ON CONFLICT … DO UPDATE` à chaque nouvel achat.',
          'Crée une deuxième projection, « dépenses par jour de la semaine », sans toucher aux événements : combien de temps prend sa construction ?',
        ],
      },
    },
  ],
}
