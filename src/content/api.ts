import { Database, DoorOpen, Laptop, Server } from 'lucide-react'
import type { Lesson } from '../lesson/types'

const all = ['client', 'gateway', 'svc', 'db', 'e-client-gateway', 'e-gateway-svc', 'e-svc-db', 'l-client']

export const api: Lesson = {
  id: 'api',
  chapter: 'Fondamentaux',
  chapterIndex: 1,
  title: 'Concevoir une API',
  summary: 'Un contrat clair, une pagination qui tient la charge, et des retries (nouvelles tentatives) qui ne débitent pas deux fois.',
  minutes: 12,
  level: 'Débutant',
  scene: {
    nodes: [
      { id: 'client', shape: 'laptop', at: [-7, 2] },
      { id: 'gateway', shape: 'block', at: [-1, 2], icon: DoorOpen, title: 'API', subtitle: 'gateway', size: 1, height: 1 },
      { id: 'svc', shape: 'block', at: [5, 2], icon: Server, title: 'Commandes' },
      { id: 'db', shape: 'cylinder', at: [5, -4.5], icon: Database, title: 'Database (base)' },
    ],
    edges: [
      { id: 'e-client-gateway', from: 'client', to: 'gateway', arrow: 'both' },
      { id: 'e-gateway-svc', from: 'gateway', to: 'svc', arrow: 'both' },
      { id: 'e-svc-db', from: 'svc', to: 'db', arrow: 'both' },
    ],
    labels: [{ id: 'l-client', node: 'client', text: 'app mobile', icon: Laptop, dy: 92 }],
  },
  objectives: [
    { text: 'Ressources, verbes et codes HTTP', atStep: 2 },
    { text: 'La cursor pagination plutôt que l’offset', atStep: 4 },
    { text: 'Rendre une opération rejouable (Idempotency-Key)', atStep: 6 },
    { text: 'Versionner et faire du rate limiting', atStep: 8 },
  ],
  steps: [
    {
      short: 'Contrat',
      title: 'Une API est un contrat',
      badge: 'CONCEPT',
      body: [
        'L’application mobile ne connaît rien de ta base : elle ne voit que l’**API**. Ce que tu y publies, des milliers de clients vont en dépendre, parfois pendant des années.',
        'Le style le plus répandu est **REST** : on expose des **ressources** nommées (`/orders`, `/orders/42`) et on agit dessus avec les verbes HTTP.',
      ],
      show: all,
      labels: [{ id: 'l-get', node: 'gateway', text: 'GET /orders/42', tone: 'code', dy: 90 }],
      packets: [{ path: ['client', 'gateway', 'svc', 'db', 'svc', 'gateway', 'client'], kind: 'req', returnKind: 'res', delay: 0, dur: 3 }],
    },
    {
      short: 'Verbes',
      title: 'Verbes et codes de statut',
      badge: 'À RETENIR',
      body: [
        '`GET` lit, `POST` crée, `PUT` remplace, `PATCH` modifie en partie, `DELETE` supprime.',
        'Les codes de réponse disent au client quoi faire : **2xx** c’est bon (`201 Created`), **4xx** c’est ta faute, inutile de réessayer tel quel (`400`, `404`, `409 Conflict`), **5xx** c’est la nôtre, tu peux réessayer plus tard (`503`).',
        'Un client bien écrit **réessaie les 5xx et les timeouts, pas les 4xx**, sauf `429 Too Many Requests`, après le délai indiqué. Et il ne rejoue un `POST` que s’il le sait sans danger (voir plus loin).',
      ],
      show: all,
      labels: [
        { id: 'l-post', node: 'gateway', text: 'POST /orders → 201', tone: 'success', dy: 90 },
        { id: 'l-404', node: 'svc', text: 'GET /orders/999 → 404', tone: 'danger', dy: 95 },
      ],
      packets: [
        { path: ['client', 'gateway', 'svc', 'gateway', 'client'], kind: 'req', returnKind: 'res', delay: 0, dur: 2.2 },
        { path: ['client', 'gateway', 'svc', 'gateway', 'client'], kind: 'req', returnKind: 'err', delay: 1.4, dur: 2.2 },
      ],
    },
    {
      short: 'Offset',
      title: 'Paginer avec un offset',
      badge: 'PROBLÈME',
      body: [
        'Pour afficher l’historique des commandes, on pagine : `GET /orders?offset=10000&limit=20`.',
        'Pour sauter 10 000 lignes, la base doit **les lire puis les jeter**. Plus on descend dans la liste, plus chaque page est lente.',
        'Et si une commande arrive pendant qu’on fait défiler, tout se décale d’un cran : le client voit **un élément en double** ou en saute un.',
      ],
      show: all,
      states: { db: { status: 'hot', badge: 'lit 10 020 lignes' } },
      labels: [{ id: 'l-offset', node: 'gateway', text: '?offset=10000&limit=20', tone: 'code', dy: 90 }],
      packets: [{ path: ['client', 'gateway', 'svc', 'db', 'svc', 'gateway', 'client'], kind: 'req', returnKind: 'res', delay: 0, dur: 4.2 }],
      metrics: [{ label: 'Page 500 (exemple)', value: 380, unit: 'ms', tone: 'danger' }],
    },
    {
      short: 'Cursor',
      title: 'La cursor pagination',
      badge: 'ASTUCE',
      body: [
        'À la place, la réponse renvoie un **cursor** (curseur) : l’identifiant du dernier élément vu. C’est la **cursor pagination** (pagination par curseur). La page suivante demande « ce qui vient après » : `?after=ord_8f3a&limit=20`.',
        'La base saute directement au bon endroit grâce à l’index (`WHERE id < \'ord_8f3a\' ORDER BY id DESC LIMIT 20`) : la page 500 est aussi rapide que la page 1, et les insertions ne décalent plus rien.',
        'Le prix : on ne peut plus sauter directement « à la page 37 ». Pour un fil ou un historique, personne ne le demande.',
      ],
      show: all,
      states: { db: { status: 'ok', badge: 'lit 20 lignes' } },
      labels: [{ id: 'l-cursor', node: 'gateway', text: '?after=ord_8f3a&limit=20', tone: 'code', dy: 90 }],
      packets: [{ path: ['client', 'gateway', 'svc', 'db', 'svc', 'gateway', 'client'], kind: 'req', returnKind: 'res', delay: 0, dur: 2.4 }],
      metrics: [{ label: 'Page 500 (exemple)', value: 4, unit: 'ms', tone: 'success' }],
    },
    {
      short: 'Réponse perdue',
      title: 'La réponse qui se perd',
      badge: 'PROBLÈME',
      body: [
        'Le client envoie `POST /payments`. Le service **débite la carte**, puis la réponse se perd : le réseau mobile a coupé dans un tunnel.',
        'Côté client, c’est un timeout. Il ne sait pas si le paiement est passé. Il réessaie… et le client est **débité deux fois**.',
        'Sur un réseau, on ne peut jamais distinguer « la requête n’est pas arrivée » de « la réponse n’est pas revenue ».',
      ],
      show: all,
      states: { svc: { status: 'warn', badge: '2 débits' } },
      packets: [
        { path: ['client', 'gateway', 'svc'], kind: 'req', delay: 0, dur: 1.2 },
        { path: ['svc', 'gateway', 'client'], kind: 'err', delay: 1.3, dur: 1.2, stopAt: 0.55 },
        { path: ['client', 'gateway', 'svc', 'gateway', 'client'], kind: 'req', returnKind: 'res', delay: 2.8, dur: 2.4 },
      ],
    },
    {
      short: 'Idempotency',
      title: 'Rendre le retry sans danger',
      badge: 'CONCEPT',
      body: [
        'Une opération est **idempotente** si la rejouer donne le même résultat. `GET`, `PUT` et `DELETE` le sont par nature ; `POST` ne l’est pas.',
        'Pour `POST /payments`, le client génère une **idempotency key** (clé d’idempotence) unique et l’envoie dans un en-tête `Idempotency-Key: 7c1e…`. Le serveur enregistre la clé avec la réponse.',
        'Si la même clé revient, le serveur **ne débite pas une deuxième fois** : il renvoie la réponse déjà enregistrée. Le retry devient sans risque.',
      ],
      show: all,
      states: { svc: { status: 'ok', badge: 'clé déjà vue' } },
      labels: [{ id: 'l-key', node: 'gateway', text: 'Idempotency-Key: 7c1e…', tone: 'code', dy: 90 }],
      packets: [
        { path: ['client', 'gateway', 'svc', 'db'], kind: 'req', delay: 0, dur: 1.6 },
        { path: ['svc', 'gateway', 'client'], kind: 'err', delay: 1.7, dur: 1.2, stopAt: 0.55 },
        { path: ['client', 'gateway', 'svc', 'gateway', 'client'], kind: 'req', returnKind: 'hit', delay: 3.1, dur: 2.4 },
      ],
    },
    {
      short: 'Versions',
      title: 'Faire évoluer sans casser',
      badge: 'CONCEPT',
      body: [
        'Les applications mobiles installées ne se mettent pas à jour toutes seules : une vieille version appellera ton API pendant des mois.',
        'Règle d’or : **ajouter est sans danger** (un nouveau champ, un nouvel endpoint), **retirer ou renommer casse**. Pour un vrai changement, on publie une nouvelle version (`/v2/orders`) et on garde `/v1` le temps de la migration.',
      ],
      show: all,
      labels: [
        { id: 'l-v1', node: 'gateway', text: '/v1/orders', tone: 'code', dy: 90 },
        { id: 'l-v2', node: 'svc', text: '/v2/orders', tone: 'code', dy: 95 },
      ],
      packets: [
        { path: ['client', 'gateway', 'svc', 'gateway', 'client'], kind: 'req', returnKind: 'res', delay: 0, dur: 2.2 },
        { path: ['client', 'gateway', 'svc', 'gateway', 'client'], kind: 'req', returnKind: 'res', delay: 1.1, dur: 2.2 },
      ],
    },
    {
      short: 'Rate limit',
      title: 'Le rate limiting',
      badge: 'CONCEPT',
      body: [
        'Un client buggé qui boucle, ou un robot, peut envoyer des milliers de requêtes par seconde et faire tomber le service pour tout le monde.',
        'L’**API gateway** (passerelle d’API) applique un **rate limit** (limite de débit) par client : par exemple un **token bucket** (seau à jetons) de 100 tokens, rechargé de 10 par seconde. Chaque requête consomme un token ; bucket vide, réponse `429 Too Many Requests` avec `Retry-After`.',
        'Le service derrière reste protégé, et les autres clients ne voient rien.',
      ],
      show: all,
      states: { gateway: { badge: '429', status: 'warn' } },
      packets: [
        ...Array.from({ length: 4 }, (_, i) => ({ path: ['client', 'gateway', 'svc'], kind: 'req' as const, delay: i * 0.3, dur: 1.2 })),
        ...Array.from({ length: 5 }, (_, i) => ({ path: ['client', 'gateway', 'client'], kind: 'err' as const, delay: 1.3 + i * 0.25, dur: 1.1 })),
      ],
    },
    {
      short: 'Quiz 1',
      title: 'À toi : l’idempotency',
      badge: 'QUIZ',
      body: ['Le client a eu un timeout. Que peut-il rejouer sans précaution ?'],
      show: all,
      quiz: {
        question: 'Parmi ces méthodes HTTP, lesquelles sont **idempotentes** par définition ?',
        choices: ['GET et POST', 'GET, PUT et DELETE', 'POST et PATCH', 'Toutes, si le serveur est bien codé'],
        answer: 1,
        explanation:
          '`GET` ne change rien, `PUT` remplace par la même valeur, `DELETE` supprime une ressource déjà supprimée : rejouer ne change pas l’état final sur le serveur (RFC 9110). `POST` crée à chaque appel, d’où l’idempotency key.',
      },
    },
    {
      short: 'Quiz 2',
      title: 'À toi : la pagination',
      badge: 'QUIZ',
      body: ['Un cas d’entretien classique.'],
      show: all,
      quiz: {
        question: 'Tu conçois le **news feed** (fil d’actualité) d’un réseau social : nouveaux posts en continu, défilement infini. Quelle pagination ?',
        choices: [
          'Offset et limit, c’est le plus simple',
          'Un cursor (après tel identifiant ou telle date)',
          'Renvoyer tout le fil d’un coup',
          'Numéros de page avec un cache',
        ],
        answer: 1,
        explanation:
          'Le fil reçoit sans arrêt de nouveaux éléments : avec un offset, tout se décale et on voit des doublons, et les pages lointaines coûtent cher. Le cursor reste stable et utilise l’index.',
      },
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Ce qu’on attend quand on te demande « dessine l’API ».'],
      cheatsheet: {
        title: 'Concevoir une API',
        sections: [
          {
            heading: 'Le contrat',
            items: [
              'Ressources au pluriel : `/users/{id}/orders`.',
              '`GET` lire · `POST` créer · `PUT` remplacer · `PATCH` modifier · `DELETE` supprimer.',
              '**2xx** succès · **4xx** erreur du client (ne pas réessayer, sauf `429`) · **5xx** erreur serveur (réessayer avec backoff).',
            ],
          },
          {
            heading: 'Pagination',
            items: [
              '**Offset** : simple, saut de page possible, lent en profondeur, instable si insertions.',
              '**Cursor pagination** (pagination par curseur) : rapide et stable, idéal pour fils et historiques.',
              'Toujours une **limite maximale** côté serveur.',
            ],
          },
          {
            heading: 'Fiabilité',
            items: [
              '**Retries** (nouvelles tentatives) avec **exponential backoff** (attente exponentielle) + **jitter**.',
              '**Idempotency key** (clé d’idempotence, en-tête `Idempotency-Key`) pour les `POST` sensibles (paiement, commande).',
              '**Rate limiting** (limitation de débit) par **token bucket** (seau à jetons) → `429` + `Retry-After`.',
            ],
          },
          {
            heading: 'Évolution',
            items: [
              'Ajouter un champ : compatible. Retirer ou renommer : version majeure.',
              'Version dans l’URL (`/v2`) ou dans un en-tête.',
              'REST pour le public, **gRPC** entre services internes, **GraphQL** si les clients composent leurs vues.',
            ],
          },
        ],
        questions: [
          {
            q: 'Comment éviter de débiter deux fois un client qui réessaie ?',
            a: 'Le client génère une idempotency key unique par paiement et l’envoie avec la requête. Le serveur stocke (clé → résultat) de manière atomique avec le débit ; si la clé revient, il renvoie le résultat stocké sans redébiter. Les clés finissent par expirer : chez Stripe, elles peuvent être purgées au bout de 24 h.',
          },
          {
            q: 'REST, GraphQL ou gRPC ?',
            a: 'REST pour une API publique simple et cachable. GraphQL quand des clients variés veulent choisir leurs champs et éviter plusieurs allers-retours. gRPC entre microservices pour la performance et le typage strict. On justifie par les clients et les contraintes.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : rejouer un paiement sans débiter deux fois',
      badge: 'PRATIQUE',
      body: ['Tu rejoues un `POST /payments` comme le ferait un client après un timeout, sans puis avec une idempotency key, puis tu compares offset et cursor pagination sur un million de lignes.'],
      practice: {
        goal: 'Voir un retry créer un deuxième paiement, puis la même requête avec `Idempotency-Key` renvoyer le premier. Et voir PostgreSQL lire 900 020 lignes pour un offset, contre 20 avec un cursor.',
        needs: ['labo'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: 'Sans clé : envoie deux fois le même paiement, comme un client qui réessaie, puis compte les paiements en base.',
            code: `curl -s -X POST "localhost:8089/payments" -H "Content-Type: application/json" -d '{"amount": 4200}'\ncurl -s -X POST "localhost:8089/payments" -H "Content-Type: application/json" -d '{"amount": 4200}'\ncurl -s "localhost:8089/payments/count"`,
          },
          {
            text: 'Avec une idempotency key : envoie deux fois le même paiement avec l’en-tête `Idempotency-Key`. `-i` affiche le statut et l’en-tête `X-Instance` : le load balancer envoie souvent les deux essais à deux instances différentes.',
            code: `curl -si -X POST "localhost:8089/payments" -H "Idempotency-Key: commande-42" -H "Content-Type: application/json" -d '{"amount": 4200}'\ncurl -si -X POST "localhost:8089/payments" -H "Idempotency-Key: commande-42" -H "Content-Type: application/json" -d '{"amount": 4200}'\ncurl -s "localhost:8089/payments/count"`,
          },
          {
            text: 'Passe à la pagination. Crée une table `orders` d’un million de commandes, avec une clé primaire (donc un index).',
            code: 'docker compose exec db psql -U lab -c "CREATE TABLE orders AS SELECT generate_series(1, 1000000) AS id" -c "ALTER TABLE orders ADD PRIMARY KEY (id)"',
          },
          {
            text: 'Demande une page lointaine avec un **offset**. `EXPLAIN ANALYZE` exécute la requête et montre combien de lignes la base a lues (`rows=`) et le temps total (`Execution Time`).',
            code: 'docker compose exec db psql -U lab -c "EXPLAIN ANALYZE SELECT id FROM orders ORDER BY id DESC LIMIT 20 OFFSET 900000"',
          },
          {
            text: 'La même page avec un **cursor** : la page précédente s’arrêtait à l’id 100001, on demande les 20 suivants.',
            code: 'docker compose exec db psql -U lab -c "EXPLAIN ANALYZE SELECT id FROM orders WHERE id < 100001 ORDER BY id DESC LIMIT 20"',
          },
        ],
        check: [
          'Sans clé, les deux réponses portent deux `id` différents et le compteur augmente de **2** : le client est débité deux fois.',
          'Avec la clé, la première réponse est `201 Created` avec `"replayed":false`, la seconde `200 OK` avec le **même `id`** et `"replayed":true`, même quand `X-Instance` diffère. Le compteur n’augmente que de **1** : la clé est gardée dans PostgreSQL, partagé par toutes les instances.',
          'Avec l’offset, la ligne `Index Only Scan` affiche `rows=900020` et `Execution Time` est **de l’ordre de 100 à 200 ms**.',
          'Avec le cursor, elle affiche `rows=20` et `Execution Time` passe **sous la milliseconde** (environ 0,04 ms sur la machine de test), pour les mêmes 20 lignes.',
        ],
        more: [
          'Que se passe-t-il si tu renvoies la clé `commande-42` avec un autre montant ? Est-ce le comportement que tu voudrais en production ?',
          'Insère des commandes plus récentes pendant que tu pagines (`INSERT INTO orders VALUES (1000001)`) : quelle méthode montre un doublon à la page suivante ?',
        ],
      },
    },
  ],
}
