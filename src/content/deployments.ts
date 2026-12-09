import { Laptop, Flag } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { deploy, deployNodes } from './sims/deploy'

const edges = deploy.edges({ placed: {}, settings: {} })
const v1Only = ['users', 'lb', 'v1', 'db', 'e-users-lb', 'e-lb-v1', 'e-v1-db', 'l-users']
const both = [...v1Only, 'v2', 'e-lb-v2', 'e-v2-db']

const via = (srv: 'v1' | 'v2', delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec =>
  kind === 'err'
    ? { path: ['users', 'lb', srv, 'lb', 'users'], kind: 'err', delay, dur: 2 }
    : { path: ['users', 'lb', srv, 'db', srv, 'lb', 'users'], kind, returnKind: 'res', delay, dur: 2.6 }

export const deployments: Lesson = {
  id: 'deployments',
  chapter: 'Production & multi-region',
  chapterIndex: 7,
  title: 'Déployer sans casser',
  summary: 'Mettre en production plusieurs fois par jour, en limitant ce qu’un bug peut abîmer.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: {
    nodes: deployNodes,
    edges,
    labels: [{ id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 88 }],
  },
  objectives: [
    { text: 'Rolling, blue-green, canary', atStep: 5 },
    { text: 'Un rollback automatique', atStep: 6 },
    { text: 'Séparer déploiement et activation', atStep: 7 },
    { text: 'Migrer une base sans bloquer le rollback', atStep: 8 },
  ],
  steps: [
    {
      short: 'Le grand soir',
      title: 'Le déploiement du vendredi soir',
      badge: 'PROBLÈME',
      body: [
        'On arrête les serveurs, on installe la nouvelle version, on redémarre, on croise les doigts. Le site connaît quelques minutes de **downtime** (coupure), et si la version est boguée, **tous** les clients le découvrent en même temps.',
        'Résultat : on déploie rarement, avec beaucoup de changements à la fois… donc plus de risques. Le but est l’inverse : des déploiements **petits, fréquents et sans danger**.',
      ],
      show: v1Only,
      states: { v1: { status: 'down', badge: 'redémarre…' } },
      packets: [via('v1', 0, 'err'), via('v1', 0.8, 'err')],
    },
    {
      short: 'Rolling',
      title: 'Le rolling deployment',
      badge: 'CONCEPT',
      body: [
        'Avec un **rolling deployment** (déploiement progressif), on remplace les serveurs **un par un** : on en retire un du **load balancer** (répartiteur de charge), on le met à jour, on vérifie son **health check** (vérification de santé), on le remet, et on passe au suivant. Pas de coupure.',
        'C’est la stratégie par défaut des Deployments Kubernetes (`RollingUpdate`, 25 % de pods en plus ou en moins à la fois). Mais pendant le déploiement, **v1 et v2 tournent ensemble** : elles doivent être compatibles. Et le **rollback** (retour arrière) demande un nouveau rolling deployment, dans l’autre sens.',
      ],
      show: both,
      states: { v1: { badge: '3 serveurs' }, v2: { badge: '1 serveur' } },
      packets: [via('v1', 0), via('v2', 0.6), via('v1', 1.2), via('v1', 1.8)],
    },
    {
      short: 'Blue-green',
      title: 'Blue-green : basculer d’un coup',
      badge: 'CONCEPT',
      body: [
        'Avec un **blue-green deployment** (déploiement bleu-vert), on monte un **environnement complet** en v2 (le vert) à côté de la v1 (le bleu). On le teste, puis le load balancer **bascule tout le trafic** d’un coup.',
        'Le rollback est instantané : on rebascule. Le prix : le double de serveurs pendant le déploiement, et **100 % des clients** passent en même temps sur la nouvelle version.',
      ],
      show: both,
      states: { v1: { badge: 'en attente' }, v2: { badge: '100 %', status: 'ok' } },
      packets: [via('v2', 0), via('v2', 0.6), via('v2', 1.2)],
    },
    {
      short: 'Canary',
      title: 'Le canary : quelques clients d’abord',
      badge: 'À RETENIR',
      body: [
        'Avec un **canary deployment** (déploiement canari), comme le canari qu’on descendait dans la mine, la v2 reçoit d’abord une **petite part** du trafic : 1 %, puis 5 %, 25 %, 100 %.',
        'À chaque palier, on **compare** ses erreurs et sa latence à celles de la v1. Si un bug passe, il ne touche que 5 % des clients, pendant quelques minutes.',
      ],
      show: both,
      states: { v1: { badge: '95 %' }, v2: { badge: '5 %', status: 'warn' } },
      packets: [via('v1', 0), via('v1', 0.4), via('v2', 0.8, 'err'), via('v1', 1.2), via('v1', 1.6)],
    },
    {
      short: 'Rollback',
      title: 'Un rollback sans attendre un humain',
      badge: 'ASTUCE',
      body: [
        'Si un humain doit remarquer le problème, comprendre, puis décider, il se passe vite de longues minutes (20 dans l’exercice). Une **automated canary analysis** (analyse automatique du canari) compare les metrics des deux versions et **annule le déploiement** dès qu’elles divergent.',
        'Règle d’or : savoir faire un rollback **plus vite** qu’on ne sait corriger. On corrige ensuite, au calme.',
      ],
      show: both,
      states: { v2: { badge: 'retirée', status: 'ok' }, v1: { badge: '100 %' } },
      packets: [via('v2', 0, 'err'), via('v1', 0.8), via('v1', 1.4)],
      metrics: [
        { label: 'Rollback manuel', value: 20, unit: 'min', tone: 'danger' },
        { label: 'Rollback automatique', value: 2, unit: 'min', tone: 'success' },
      ],
    },
    {
      short: 'Feature flags',
      title: 'Déployer n’est pas activer',
      badge: 'CONCEPT',
      body: [
        'Avec un **feature flag** (drapeau de fonctionnalité), le nouveau code est déployé **éteint**. On l’active ensuite, sans déployer, pour l’équipe, puis 1 % des clients, puis tout le monde. En cas de problème, on l’éteint en une seconde.',
        'Contrepartie : chaque flag est une branche dans le code. On les supprime une fois la fonctionnalité stabilisée.',
      ],
      show: both,
      labels: [{ id: 'l-flag', node: 'v2', text: 'nouveau_paiement : 1 %', icon: Flag, tone: 'note', dx: 0, dy: -110 }],
      packets: [via('v2', 0), via('v2', 0.8)],
    },
    {
      short: 'Migrations',
      title: 'La base, piège du rollback',
      badge: 'PROBLÈME',
      body: [
        'La v2 **renomme** une colonne. Si on revient à la v1, elle cherche l’ancienne colonne… qui n’existe plus. Le rollback est devenu impossible.',
        'Solution : migrer **en plusieurs temps** (**expand / contract**, étendre puis contracter). 1) **Ajouter** la nouvelle colonne, faire du **dual write** (double écriture) dans les deux. 2) Recopier les anciennes lignes, lire la nouvelle. 3) Bien plus tard, **supprimer** l’ancienne. À chaque étape, la version précédente fonctionne encore.',
      ],
      show: both,
      labels: [{ id: 'l-mig', node: 'db', text: 'ADD COLUMN adresse_livraison', tone: 'code', dx: 0, dy: -115 }],
      packets: [via('v1', 0), via('v2', 0.8)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de mise en production.'],
      show: both,
      quiz: {
        question: 'Tu veux tester un nouveau moteur de recommandations sur 2 % des clients, et pouvoir l’éteindre en une seconde. Quel outil ?',
        choices: ['Un blue-green deployment', 'Un feature flag', 'Un rolling restart (redémarrage progressif)', 'Une nouvelle base de données'],
        answer: 1,
        explanation:
          'Le code est déjà déployé ; le flag décide pour qui il est actif. On ouvre à 2 %, on mesure, et on éteint sans redéployer si les chiffres se dégradent.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : la mise en production du vendredi',
      badge: 'EXERCICE',
      body: [],
      sandbox: deploy,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur les déploiements.'],
      cheatsheet: {
        title: 'Déployer sans casser',
        sections: [
          {
            heading: 'Stratégies',
            items: [
              '**Rolling deployment** (déploiement progressif) : serveur par serveur, pas de coupure, v1 et v2 cohabitent.',
              '**Blue-green deployment** (déploiement bleu-vert) : deux environnements, bascule et rollback instantanés, double coût.',
              '**Canary deployment** (déploiement canari) : 1 % → 5 % → 25 % → 100 %, comparaison automatique.',
            ],
          },
          {
            heading: 'Rollback',
            items: ['**Rollback** (retour arrière) automatique, sur les metrics du canary.', 'Plus rapide que corriger.', 'Toujours possible : v1 et v2 compatibles.'],
          },
          {
            heading: 'Activation',
            items: ['**Feature flags** (drapeaux de fonctionnalité) : déployer éteint, activer progressivement.', 'Supprimer les flags une fois stabilisés.'],
          },
          {
            heading: 'Base de données',
            items: ['**Expand / contract** (étendre puis contracter) : ajouter, **dual write** (double écriture), recopier, supprimer plus tard.', 'Jamais de renommage ou suppression en une étape.'],
          },
        ],
        questions: [
          {
            q: 'Comment déploies-tu plusieurs fois par jour sans incident ?',
            a: 'Des changements petits, des tests automatiques, un canary deployment avec analyse automatique et rollback, des feature flags pour séparer déploiement et activation, et des migrations de base compatibles avec la version précédente.',
          },
          {
            q: 'Blue-green ou canary ?',
            a: 'Le blue-green donne une bascule et un rollback instantanés, utile quand on ne peut pas faire cohabiter deux versions longtemps, mais expose tout le monde d’un coup. Le canary limite l’exposition et permet de mesurer, au prix d’un déploiement plus long et d’une cohabitation des versions.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : tout redémarrer ou un par un',
      badge: 'PRATIQUE',
      body: ['Sous une charge constante, tu redémarres d’abord les trois instances de l’API d’un coup, comme au « grand soir », puis une par une, comme un rolling deployment.'],
      practice: {
        goal: 'Tu vas compter les requêtes perdues dans les deux cas : une grosse part pendant le redémarrage d’un coup, aucune pendant le redémarrage une par une.',
        needs: ['labo', 'k6'],
        minutes: 15,
        steps: [
          {
            text: 'Démarre le labo : trois instances de l’API derrière le load balancer nginx.',
            code: 'cd lab\ndocker compose up -d --build --wait',
          },
          {
            text: 'Lance une charge de 50 req/s pendant 30 s et laisse-la tourner dans ce terminal.',
            code: 'docker compose run --rm -e RATE=50 -e DURATION=30s k6 run /scripts/load.js',
          },
          {
            text: 'Dans un second terminal, dans le dossier `lab`, une dizaine de secondes après le début : redémarre **toutes** les instances en même temps. Puis lis `http_req_failed` dans le résumé de k6.',
            code: 'docker compose restart api',
          },
          {
            text: 'Relance la charge, cette fois pendant 40 s, dans le premier terminal.',
            code: 'docker compose run --rm -e RATE=50 -e DURATION=40s k6 run /scripts/load.js',
          },
          {
            text: 'Dans le second terminal, fais un **rolling deployment** : redémarre les instances **une par une**, en laissant 5 s à chacune pour revenir avant de passer à la suivante. Pendant ce temps, nginx envoie les requêtes aux deux autres. Compare `http_req_failed`.',
            code: 'for c in $(docker compose ps -q api); do docker restart $c; sleep 5; done',
          },
        ],
        check: [
          'Redémarrage d’un coup : `http_req_failed` dépasse 30 % (environ 500 requêtes sur 1 500) : nginx n’a plus aucune instance, puis les écarte toutes pendant 10 s (`fail_timeout=10s` dans sa configuration).',
          'Rolling deployment : `http_req_failed` à `0.00%` sur 2 000 requêtes.',
        ],
        more: [
          'Remplace `sleep 5` par `sleep 0` : à partir de quand le rolling deployment perd-il des requêtes, et pourquoi ?',
          'Dans `docker compose exec db psql -U lab`, imagine que la v2 renomme la colonne `price` de `items` : quelles commandes SQL écrirais-tu, dans quel ordre, pour un expand / contract qui laisse la v1 fonctionner à chaque étape ?',
        ],
      },
    },
  ],
}
