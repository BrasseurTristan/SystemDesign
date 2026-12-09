import { Activity, KeyRound, Laptop, Server, Split } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { blackFriday } from './sims/blackFriday'

const one = ['users', 's2', 'e-direct', 'l-users']
const farm = ['users', 'lb', 's1', 's2', 's3', 'e-u-lb', 'e-lb-s1', 'e-lb-s2', 'e-lb-s3', 'l-users']

/** Flux de requêtes qui passent par le répartiteur, dans l’ordre des cibles données. */
function viaLb(targets: string[], gap = 0.45, start = 0, roundTrip = true): PacketSpec[] {
  return targets.map((t, i) => ({
    path: roundTrip ? ['users', 'lb', t, 'lb', 'users'] : ['users', 'lb', t],
    kind: 'req' as const,
    returnKind: roundTrip ? ('res' as const) : undefined,
    delay: start + i * gap,
    dur: roundTrip ? 2.2 : 1.1,
  }))
}

function direct(n: number, gap: number, errEvery = 0): PacketSpec[] {
  return Array.from({ length: n }, (_, i) =>
    errEvery && i % errEvery === errEvery - 1
      ? { path: ['users', 's2'], kind: 'err' as const, delay: i * gap, dur: 1, stopAt: 0.97 }
      : { path: ['users', 's2', 'users'], kind: 'req' as const, returnKind: 'res' as const, delay: i * gap, dur: 2 },
  )
}

export const loadBalancing: Lesson = {
  id: 'load-balancing',
  chapter: 'Scaling',
  chapterIndex: 2,
  title: 'Load balancing',
  summary: 'Le load balancing (répartition de charge) : répartir le trafic sur plusieurs serveurs, et survivre quand l’un d’eux tombe.',
  minutes: 15,
  level: 'Débutant',
  scene: {
    nodes: [
      { id: 'users', shape: 'laptop', at: [0, 3] },
      { id: 'lb', shape: 'block', at: [5.5, 3], color: 'mint', icon: Split, title: 'Load balancer (répartiteur)', size: 1, height: 1 },
      { id: 's1', shape: 'block', at: [11.5, -1.5], color: 'sky', icon: Server, title: 'Serveur 1' },
      { id: 's2', shape: 'block', at: [11.5, 3], color: 'sky', icon: Server, title: 'Serveur 2' },
      { id: 's3', shape: 'block', at: [11.5, 7.5], color: 'sky', icon: Server, title: 'Serveur 3' },
      { id: 'store', shape: 'block', at: [17, 3], color: 'rose', icon: KeyRound, title: 'Sessions', subtitle: 'Redis', size: 1, height: 1.1 },
    ],
    edges: [
      { id: 'e-direct', from: 'users', to: 's2', arrow: 'both' },
      { id: 'e-u-lb', from: 'users', to: 'lb', arrow: 'both' },
      { id: 'e-lb-s1', from: 'lb', to: 's1', via: [[8.5, 3], [8.5, -1.5]], arrow: 'both' },
      { id: 'e-lb-s2', from: 'lb', to: 's2', arrow: 'both' },
      { id: 'e-lb-s3', from: 'lb', to: 's3', via: [[8.5, 3], [8.5, 7.5]], arrow: 'both' },
      { id: 'e-s1-store', from: 's1', to: 'store', via: [[14.5, -1.5], [14.5, 3]], style: 'dashed', arrow: 'both' },
      { id: 'e-s2-store', from: 's2', to: 'store', style: 'dashed', arrow: 'both' },
      { id: 'e-s3-store', from: 's3', to: 'store', via: [[14.5, 7.5], [14.5, 3]], style: 'dashed', arrow: 'both' },
    ],
    labels: [{ id: 'l-users', node: 'users', text: 'utilisateurs', icon: Laptop, dy: 92 }],
  },
  objectives: [
    { text: 'Pourquoi un seul serveur finit toujours par saturer', atStep: 2 },
    { text: 'Scale up ou scale out : les limites de chacun', atStep: 5 },
    { text: 'Round-robin, least connections, weighted', atStep: 8 },
    { text: 'Health checks et sessions partagées', atStep: 10 },
    { text: 'Dimensionner une ferme qui survit à une panne', atStep: 12 },
  ],
  steps: [
    {
      short: 'Un serveur',
      title: 'Tout commence avec un serveur',
      badge: 'CONCEPT',
      body: [
        'Votre application tourne sur **un serveur**. Chaque requête des utilisateurs y arrive, il la traite, il répond.',
        'Tant que le trafic est faible, tout va bien : le serveur est occupé **40 %** du temps et répond vite.',
      ],
      show: one,
      states: { s2: { load: 0.4 } },
      packets: direct(4, 0.9),
      metrics: [
        { label: 'Trafic', value: 20, unit: 'req/s' },
        { label: 'Charge', value: 40, unit: '%', tone: 'success' },
        { label: 'Erreurs', value: 0, unit: '%' },
      ],
    },
    {
      short: 'Le pic',
      title: 'Le trafic grimpe',
      badge: 'PROBLÈME',
      body: [
        'Une campagne marketing triple le trafic. Le serveur reçoit plus de requêtes qu’il ne peut en traiter : elles s’accumulent dans une **queue** (file d’attente).',
        'La latence explose, puis la queue déborde : des requêtes sont **rejetées** (erreurs 503). Plus la charge approche 100 %, plus l’attente s’allonge vite : dans le modèle de file le plus simple (M/M/1), le temps de réponse est déjà multiplié par 5 à 80 % de charge.',
      ],
      show: one,
      states: { s2: { load: 1.3, status: 'hot', badge: '130 %' } },
      packets: direct(10, 0.32, 3),
      metrics: [
        { label: 'Trafic', value: 65, unit: 'req/s' },
        { label: 'Charge', value: 130, unit: '%', tone: 'danger' },
        { label: 'Erreurs', value: 23, unit: '%', tone: 'danger' },
      ],
    },
    {
      short: 'Scale up',
      title: 'Solution 1 : un plus gros serveur',
      body: [
        'Le **scale up** (montée en charge verticale) : on remplace la machine par une plus puissante. 2× plus de CPU, la charge retombe à 65 %.',
        'C’est simple, sans changer une ligne de code. Mais il existe une **taille maximale**, les plus grosses machines coûtent cher, et le changement demande souvent un redémarrage.',
      ],
      show: one,
      states: { s2: { scale: 1.4, title: 'Gros\nserveur', load: 0.65, status: 'ok', badge: '32 vCPU' } },
      packets: direct(10, 0.32),
      metrics: [
        { label: 'Trafic', value: 65, unit: 'req/s' },
        { label: 'Charge', value: 65, unit: '%', tone: 'success' },
        { label: 'Coût', value: 2, unit: '× / mois', tone: 'warn' },
      ],
    },
    {
      short: 'Panne',
      title: 'Le single point of failure',
      badge: 'PROBLÈME',
      body: [
        'Un jour, le gros serveur tombe : panne disque, mise à jour ratée, ou simple redémarrage. **Tout le site est hors ligne.**',
        'C’est un **single point of failure** (SPOF, point de défaillance unique) : une seule pièce dont la panne arrête tout. Plus elle est grosse, plus la chute fait mal.',
      ],
      show: one,
      states: { s2: { scale: 1.4, title: 'Gros\nserveur', status: 'down' } },
      packets: Array.from({ length: 6 }, (_, i) => ({ path: ['users', 's2'], kind: 'err' as const, delay: i * 0.5, dur: 1, stopAt: 0.97 })),
      metrics: [
        { label: 'Trafic', value: 65, unit: 'req/s' },
        { label: 'Disponibilité', value: 0, unit: '%', tone: 'danger' },
        { label: 'Erreurs', value: 100, unit: '%', tone: 'danger' },
      ],
    },
    {
      short: 'Scale out',
      title: 'Solution 2 : plusieurs serveurs',
      badge: 'CONCEPT',
      body: [
        'Le **scale out** (montée en charge horizontale) : trois serveurs ordinaires au lieu d’un gros. Il faut alors quelqu’un pour distribuer les requêtes : le **load balancer** (répartiteur de charge, LB).',
        'Les utilisateurs ne voient qu’une seule adresse, celle du LB. Lui choisit un serveur pour chaque requête. Besoin de plus de capacité ? On **ajoute un serveur**, sans rien couper.',
      ],
      show: farm,
      states: { s1: { load: 0.43 }, s2: { load: 0.43 }, s3: { load: 0.43 } },
      packets: viaLb(['s1', 's2', 's3', 's1', 's2', 's3', 's1', 's2', 's3']),
      metrics: [
        { label: 'Trafic', value: 65, unit: 'req/s' },
        { label: 'Charge moy.', value: 43, unit: '%', tone: 'success' },
        { label: 'Coût', value: 3, unit: '× / mois', tone: 'success' },
      ],
    },
    {
      short: 'Round-robin',
      title: 'Algorithme 1 : round-robin',
      badge: 'CONCEPT',
      body: [
        'Le plus simple : **chacun son tour**. Requête 1 → serveur 1, requête 2 → serveur 2, requête 3 → serveur 3, puis on recommence.',
        'Parfait quand les serveurs sont identiques et les requêtes se ressemblent. Mais il ne regarde **ni la charge, ni la vitesse** de chaque serveur.',
      ],
      show: farm,
      labels: [
        { id: 'rr1', node: 's1', text: '1 · 4 · 7', dx: 130, dy: -10, tone: 'note' },
        { id: 'rr2', node: 's2', text: '2 · 5 · 8', dx: 130, dy: -10, tone: 'note' },
        { id: 'rr3', node: 's3', text: '3 · 6 · 9', dx: 130, dy: -10, tone: 'note' },
      ],
      states: { s1: { load: 0.43 }, s2: { load: 0.43 }, s3: { load: 0.43 } },
      packets: viaLb(['s1', 's2', 's3', 's1', 's2', 's3', 's1', 's2', 's3'], 0.55, 0, false),
    },
    {
      short: 'Least conn.',
      title: 'Algorithme 2 : least connections',
      body: [
        'Certaines requêtes sont lourdes (un export PDF, une recherche complexe). Le serveur 1 en traite une qui dure plusieurs secondes.',
        'Avec **least connections** (moins de connexions), le LB envoie chaque nouvelle requête au serveur qui en a le **moins en cours**. Le serveur 1 est épargné le temps de finir.',
      ],
      show: farm,
      states: {
        s1: { load: 0.95, status: 'warn', badge: 'export PDF…' },
        s2: { load: 0.6 },
        s3: { load: 0.62 },
      },
      packets: viaLb(['s2', 's3', 's2', 's3', 's2', 's3', 's2', 's3'], 0.5, 0, false),
    },
    {
      short: 'Weighted',
      title: 'Algorithme 3 : weighted',
      body: [
        'Le serveur 3 est une machine plus ancienne, **deux fois plus lente**. On donne à chaque serveur un **poids** proportionnel à sa capacité : 2, 2 et 1. C’est l’algorithme **weighted** (pondéré).',
        'Sur 5 requêtes, le LB en envoie 2 au serveur 1, 2 au serveur 2 et 1 seule au 3. Chacun est chargé selon ce qu’il peut encaisser.',
      ],
      show: farm,
      labels: [
        { id: 'w1', node: 's1', text: 'poids 2', dx: 125, dy: -10, tone: 'note' },
        { id: 'w2', node: 's2', text: 'poids 2', dx: 125, dy: -10, tone: 'note' },
        { id: 'w3', node: 's3', text: 'poids 1', dx: 125, dy: -10, tone: 'note' },
      ],
      states: {
        s1: { load: 0.7 },
        s2: { load: 0.7 },
        s3: { load: 0.7, title: 'Ancien', subtitle: '×0,5' },
      },
      packets: viaLb(['s1', 's2', 's3', 's1', 's2', 's1', 's2', 's3', 's1', 's2'], 0.4, 0, false),
    },
    {
      short: 'Health check',
      title: 'Health checks : écarter un serveur malade',
      badge: 'CONCEPT',
      body: [
        'À intervalle régulier (toutes les 30 s par défaut sur un ALB d’AWS, souvent réglé plus court), le LB fait un **health check** (vérification de santé) sur chaque serveur (`GET /health`). Le serveur 3 ne répond plus : après quelques échecs consécutifs (2 par défaut sur un ALB), le LB le **retire de la rotation**.',
        'Le trafic se répartit sur les deux survivants. Quand le serveur 3 revient, il est réintégré automatiquement. C’est pour ça qu’on garde **une machine de marge** (N+1).',
      ],
      show: farm,
      states: { s1: { load: 0.65 }, s2: { load: 0.65 }, s3: { status: 'down' } },
      labels: [{ id: 'hc', node: 'lb', text: 'GET /health · 5 s', icon: Activity, dy: -95 }],
      packets: [
        { path: ['lb', 's1', 'lb'], kind: 'hs', delay: 0, dur: 1.2 },
        { path: ['lb', 's2', 'lb'], kind: 'hs', delay: 0, dur: 1 },
        { path: ['lb', 's3'], kind: 'err', delay: 0, dur: 0.8, stopAt: 0.97 },
        ...viaLb(['s1', 's2', 's1', 's2', 's1', 's2'], 0.45, 1.4, false),
      ],
      metrics: [
        { label: 'Serveurs sains', value: 2, unit: '/ 3', tone: 'warn' },
        { label: 'Charge moy.', value: 65, unit: '%', tone: 'warn' },
        { label: 'Erreurs', value: 0, unit: '%', tone: 'success' },
      ],
    },
    {
      short: 'Sessions',
      title: 'Où ranger les sessions ?',
      badge: 'ASTUCE',
      body: [
        'Un utilisateur se connecte sur le serveur 1, qui garde sa session **en mémoire**. Requête suivante → serveur 2 : il ne le connaît pas. **Déconnecté !**',
        'Rustine : les **sticky sessions** (sessions collantes : le LB renvoie toujours le même utilisateur au même serveur). Mais la charge se déséquilibre, et une panne déconnecte tous ses utilisateurs.',
        'La vraie solution : des serveurs **stateless** (sans état), et les sessions dans un **stockage partagé** comme Redis. N’importe quel serveur peut alors répondre à n’importe qui.',
      ],
      show: [...farm, 'store', 'e-s1-store', 'e-s2-store', 'e-s3-store'],
      states: { s1: { load: 0.7 }, s2: { load: 0.7 }, s3: { load: 0.7 } },
      packets: [
        { path: ['users', 'lb', 's1'], kind: 'req', delay: 0, dur: 1.1 },
        { path: ['s1', 'store', 's1'], kind: 'req', returnKind: 'res', delay: 1.15, dur: 1 },
        { path: ['users', 'lb', 's3'], kind: 'req', delay: 2.4, dur: 1.1 },
        { path: ['s3', 'store', 's3'], kind: 'req', returnKind: 'res', delay: 3.55, dur: 1 },
      ],
    },
    {
      short: 'Quiz',
      title: 'Et si c’est le LB qui tombe ?',
      badge: 'QUIZ',
      body: ['Vous avez supprimé le SPOF côté serveurs… mais le load balancer est maintenant une pièce unique.'],
      show: farm,
      focus: ['lb', 'e-u-lb', 'users', 'l-users'],
      quiz: {
        question: 'Comment éviter que le load balancer devienne lui-même un single point of failure ?',
        choices: [
          'Prendre une machine beaucoup plus puissante pour le LB',
          'Deux LB : un actif, un en attente, qui reprend l’adresse IP si le premier tombe',
          'Ajouter plus de serveurs derrière le LB',
          'Supprimer le LB et donner l’adresse d’un serveur au hasard',
        ],
        answer: 1,
        explanation:
          'On **duplique le LB** : une paire **active-passive** (actif/passif) qui partage une IP flottante (ou plusieurs LB actifs annoncés par DNS / anycast). Une machine plus grosse reste un SPOF, et plus de serveurs ne servent à rien si l’entrée est coupée. En pratique, les LB managés du cloud (AWS ALB, GCP LB…) sont déjà redondants.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le rush du Black Friday',
      badge: 'EXERCICE',
      body: [],
      sandbox: blackFriday,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel du load balancing, à réviser avant un entretien.'],
      cheatsheet: {
        title: 'Load balancing',
        sections: [
          {
            heading: 'Scaler',
            items: [
              '**Scale up** (montée en charge verticale) : machine plus grosse. Simple, mais plafond, coût et SPOF.',
              '**Scale out** (montée en charge horizontale) : plus de machines derrière un **load balancer** (LB, répartiteur de charge). Nécessite des serveurs **stateless** (sans état).',
              'Garder une marge **N+1** : la ferme doit tenir la charge avec une machine en moins.',
            ],
          },
          {
            heading: 'Algorithmes',
            items: [
              '**Round-robin** : chacun son tour. Serveurs et requêtes homogènes.',
              '**Least connections** (moins de connexions) : requêtes de durées très variables.',
              '**Weighted** (pondéré) : machines de capacités différentes.',
              '**Hash (IP, clé)** : même client → même serveur (cache local, **sticky sessions**, sessions collantes).',
            ],
          },
          {
            heading: 'Niveaux',
            items: [
              '**L4** (TCP/UDP) : rapide, ne lit pas le contenu.',
              '**L7** (HTTP) : route selon l’URL, les en-têtes, les cookies.',
              'Les deux peuvent terminer TLS. Le LB lui-même peut devenir un goulot : on le double (active-passive ou active-active).',
              'DNS / anycast pour répartir entre régions.',
            ],
          },
          {
            heading: 'Fiabilité',
            items: [
              '**Health checks** (vérifications de santé) actifs (`/health`) et passifs (erreurs observées).',
              '**Connection draining** : finir les requêtes en cours avant de retirer un serveur.',
              'LB redondant : paire active-passive, IP flottante, ou service managé.',
              'Sessions dans un **stockage partagé** (Redis) plutôt qu’en sticky sessions.',
            ],
          },
        ],
        questions: [
          {
            q: 'Quelle différence entre un load balancer L4 et L7 ?',
            a: 'L4 répartit des connexions TCP/UDP sans lire leur contenu : très rapide, mais aveugle. L7 comprend HTTP : il peut router `/api` et `/images` vers des pools différents, lire les cookies, terminer TLS, réessayer une requête. Il coûte un peu plus de CPU et de latence.',
          },
          {
            q: 'Un de vos serveurs est deux fois plus lent que les autres. Quel algorithme choisir ?',
            a: 'Un algorithme weighted (pondéré : poids proportionnel à la capacité). Least connections aide, car un serveur lent garde ses requêtes plus longtemps, mais à égalité il lui en envoie autant qu’aux autres. Le round-robin pur le surchargerait.',
          },
          {
            q: 'Comment ajouter ou retirer un serveur sans couper de requêtes ?',
            a: 'Ajout : le serveur démarre, passe ses health checks, puis le LB l’intègre. Retrait : on le marque « draining », le LB n’y envoie plus de nouvelles requêtes et attend que celles en cours se terminent, puis on l’arrête.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : couper un serveur sous la charge',
      badge: 'PRATIQUE',
      body: ['Tu regardes le load balancer nginx du labo répartir les requêtes en round-robin, tu arrêtes une instance en pleine charge, puis tu en ajoutes une quatrième.'],
      practice: {
        goal: 'Voir les requêtes tourner sur 3 instances, aucune erreur quand l’une d’elles s’arrête en pleine charge, puis une quatrième instance entrer dans la rotation.',
        needs: ['labo', 'k6'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo : nginx (`lb`) devant 3 instances de l’API.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: 'Envoie 9 requêtes et compte qui a répondu : c’est du **round-robin**.',
            code: 'for i in $(seq 9); do curl -s "localhost:8089/whoami"; echo; done | sort | uniq -c',
          },
          {
            text: 'Dans un premier terminal, lance 50 requêtes par seconde pendant 30 s. Dans un second terminal (aussi dans `lab`), arrête une instance **pendant** que k6 tourne. Puis lis la ligne `http_req_failed` du résumé de k6.',
            code: '# terminal 1\ndocker compose run --rm -e TARGET=/whoami -e RATE=50 -e DURATION=30s k6 run /scripts/load.js\n# terminal 2, pendant le test\ndocker stop $(docker compose ps -q api | head -1)',
          },
          {
            text: 'Refais le décompte de l’étape 2 : il ne reste que deux instances. nginx fait ici un **health check** passif : une erreur de connexion écarte l’instance pendant 10 s (`max_fails=1 fail_timeout=10s` dans `lab/nginx/nginx.conf`), et `proxy_next_upstream` renvoie la requête ratée vers une autre instance.',
            code: 'for i in $(seq 9); do curl -s "localhost:8089/whoami"; echo; done | sort | uniq -c',
          },
          {
            text: 'Redémarre l’instance, attends une dizaine de secondes, et refais le décompte : elle est revenue dans la rotation.',
            code: 'docker compose up -d --wait api\nsleep 10\nfor i in $(seq 9); do curl -s "localhost:8089/whoami"; echo; done | sort | uniq -c',
          },
          {
            text: 'Scale out : passe à 4 instances, puis compte sur 12 requêtes. Ensuite, demande à nginx de relire sa configuration (il ne résout le nom `api` qu’au démarrage) et compte à nouveau.',
            code: 'docker compose up -d --wait --scale api=4 api\nfor i in $(seq 12); do curl -s "localhost:8089/whoami"; echo; done | sort | uniq -c\ndocker compose exec lb nginx -s reload\nfor i in $(seq 12); do curl -s "localhost:8089/whoami"; echo; done | sort | uniq -c',
          },
          {
            text: 'Reviens à 3 instances.',
            code: 'docker compose up -d --wait api\ndocker compose exec lb nginx -s reload',
          },
        ],
        check: [
          'Étape 2 : trois identifiants d’instance, **3 fois chacun**.',
          'Pendant l’arrêt, k6 affiche `http_req_failed: 0.00%` (environ 1 500 requêtes sur 1 500) : aucun utilisateur n’a vu la panne.',
          'Après l’arrêt, **deux** identifiants seulement (4 et 5 réponses, ou l’inverse) ; après le redémarrage et 10 s d’attente, de nouveau **trois**.',
          'Avec 4 instances, le premier décompte ne montre encore que **3** identifiants ; après `nginx -s reload`, **4 identifiants, 3 fois chacun**.',
        ],
        more: [
          'Lance k6 sur `/slow?ms=2000` pendant que tu arrêtes une instance : `http_req_failed` reste-t-il à 0 ? Pourquoi `docker stop` laisse-t-il finir les requêtes en cours (regarde la fin de `lab/api/server.js`) ?',
          'Arrête deux instances sur trois pendant le test de charge : où se situe la limite ?',
        ],
      },
    },
  ],
}
