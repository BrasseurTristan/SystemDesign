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
  chapter: 'En production',
  chapterIndex: 5,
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
    { text: 'Rolling, bleu-vert, canari', atStep: 5 },
    { text: 'Revenir en arrière automatiquement', atStep: 6 },
    { text: 'Séparer déploiement et activation', atStep: 7 },
    { text: 'Migrer une base sans bloquer le retour arrière', atStep: 8 },
  ],
  steps: [
    {
      short: 'Le grand soir',
      title: 'Le déploiement du vendredi soir',
      badge: 'PROBLÈME',
      body: [
        'On arrête les serveurs, on installe la nouvelle version, on redémarre, on croise les doigts. Le site est coupé quelques minutes, et si la version est boguée, **tous** les clients le découvrent en même temps.',
        'Résultat : on déploie rarement, avec beaucoup de changements à la fois… donc plus de risques. Le but est l’inverse : des déploiements **petits, fréquents et sans danger**.',
      ],
      show: v1Only,
      states: { v1: { status: 'down', badge: 'redémarre…' } },
      packets: [via('v1', 0, 'err'), via('v1', 0.8, 'err')],
    },
    {
      short: 'Rolling',
      title: 'Le déploiement progressif (rolling)',
      badge: 'CONCEPT',
      body: [
        'On remplace les serveurs **un par un** : on en retire un du répartiteur, on le met à jour, on vérifie sa santé, on le remet, et on passe au suivant. Pas de coupure.',
        'C’est la stratégie par défaut des Deployments Kubernetes (`RollingUpdate`, 25 % de pods en plus ou en moins à la fois). Mais pendant le déploiement, **v1 et v2 tournent ensemble** : elles doivent être compatibles. Et revenir en arrière demande un nouveau déploiement progressif, dans l’autre sens.',
      ],
      show: both,
      states: { v1: { badge: '3 serveurs' }, v2: { badge: '1 serveur' } },
      packets: [via('v1', 0), via('v2', 0.6), via('v1', 1.2), via('v1', 1.8)],
    },
    {
      short: 'Bleu-vert',
      title: 'Bleu-vert : basculer d’un coup',
      badge: 'CONCEPT',
      body: [
        'On monte un **environnement complet** en v2 (le vert) à côté de la v1 (le bleu). On le teste, puis le répartiteur **bascule tout le trafic** d’un coup.',
        'Revenir en arrière est instantané : on rebascule. Le prix : le double de serveurs pendant le déploiement, et **100 % des clients** passent en même temps sur la nouvelle version.',
      ],
      show: both,
      states: { v1: { badge: 'en attente' }, v2: { badge: '100 %', status: 'ok' } },
      packets: [via('v2', 0), via('v2', 0.6), via('v2', 1.2)],
    },
    {
      short: 'Canari',
      title: 'Le canari : quelques clients d’abord',
      badge: 'À RETENIR',
      body: [
        'Comme le canari qu’on descendait dans la mine, la v2 reçoit d’abord une **petite part** du trafic : 1 %, puis 5 %, 25 %, 100 %.',
        'À chaque palier, on **compare** ses erreurs et sa latence à celles de la v1. Si un bug passe, il ne touche que 5 % des clients, pendant quelques minutes.',
      ],
      show: both,
      states: { v1: { badge: '95 %' }, v2: { badge: '5 %', status: 'warn' } },
      packets: [via('v1', 0), via('v1', 0.4), via('v2', 0.8, 'err'), via('v1', 1.2), via('v1', 1.6)],
    },
    {
      short: 'Retour arrière',
      title: 'Revenir en arrière sans attendre un humain',
      badge: 'ASTUCE',
      body: [
        'Si un humain doit remarquer le problème, comprendre, puis décider, il se passe vite de longues minutes (20 dans l’exercice). Une **analyse automatique du canari** compare les métriques des deux versions et **annule le déploiement** dès qu’elles divergent.',
        'Règle d’or : savoir revenir en arrière **plus vite** qu’on ne sait corriger. On corrige ensuite, au calme.',
      ],
      show: both,
      states: { v2: { badge: 'retirée', status: 'ok' }, v1: { badge: '100 %' } },
      packets: [via('v2', 0, 'err'), via('v1', 0.8), via('v1', 1.4)],
      metrics: [
        { label: 'Retour manuel', value: 20, unit: 'min', tone: 'danger' },
        { label: 'Retour automatique', value: 2, unit: 'min', tone: 'success' },
      ],
    },
    {
      short: 'Feature flags',
      title: 'Déployer n’est pas activer',
      badge: 'CONCEPT',
      body: [
        'Avec un **feature flag**, le nouveau code est déployé **éteint**. On l’active ensuite, sans déployer, pour l’équipe, puis 1 % des clients, puis tout le monde. En cas de problème, on l’éteint en une seconde.',
        'Contrepartie : chaque flag est une branche dans le code. On les supprime une fois la fonctionnalité stabilisée.',
      ],
      show: both,
      labels: [{ id: 'l-flag', node: 'v2', text: 'nouveau_paiement : 1 %', icon: Flag, tone: 'note', dx: 0, dy: -110 }],
      packets: [via('v2', 0), via('v2', 0.8)],
    },
    {
      short: 'Migrations',
      title: 'La base, piège du retour arrière',
      badge: 'PROBLÈME',
      body: [
        'La v2 **renomme** une colonne. Si on revient à la v1, elle cherche l’ancienne colonne… qui n’existe plus. Revenir en arrière est devenu impossible.',
        'Solution : migrer **en plusieurs temps** (expand / contract). 1) **Ajouter** la nouvelle colonne, écrire dans les deux. 2) Recopier les anciennes lignes, lire la nouvelle. 3) Bien plus tard, **supprimer** l’ancienne. À chaque étape, la version précédente fonctionne encore.',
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
        choices: ['Un déploiement bleu-vert', 'Un feature flag', 'Un redémarrage progressif', 'Une nouvelle base de données'],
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
              '**Rolling** : serveur par serveur, pas de coupure, v1 et v2 cohabitent.',
              '**Bleu-vert** : deux environnements, bascule et retour instantanés, double coût.',
              '**Canari** : 1 % → 5 % → 25 % → 100 %, comparaison automatique.',
            ],
          },
          {
            heading: 'Retour arrière',
            items: ['Automatique, sur les métriques du canari.', 'Plus rapide que corriger.', 'Toujours possible : v1 et v2 compatibles.'],
          },
          {
            heading: 'Activation',
            items: ['**Feature flags** : déployer éteint, activer progressivement.', 'Supprimer les flags une fois stabilisés.'],
          },
          {
            heading: 'Base de données',
            items: ['**Expand / contract** : ajouter, double écriture, recopier, supprimer plus tard.', 'Jamais de renommage ou suppression en une étape.'],
          },
        ],
        questions: [
          {
            q: 'Comment déploies-tu plusieurs fois par jour sans incident ?',
            a: 'Des changements petits, des tests automatiques, un déploiement canari avec analyse automatique et retour arrière, des feature flags pour séparer déploiement et activation, et des migrations de base compatibles avec la version précédente.',
          },
          {
            q: 'Bleu-vert ou canari ?',
            a: 'Le bleu-vert donne une bascule et un retour instantanés, utile quand on ne peut pas faire cohabiter deux versions longtemps, mais expose tout le monde d’un coup. Le canari limite l’exposition et permet de mesurer, au prix d’un déploiement plus long et d’une cohabitation des versions.',
          },
        ],
      },
    },
  ],
}
