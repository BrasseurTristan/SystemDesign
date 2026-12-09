import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { CACHES, hashNodes, hashRing } from './sims/hashRing'

const edges = hashRing.edges({ placed: {}, settings: {} })
const caches = (n: number) => CACHES.slice(0, n).flatMap((c) => [c, `e-${c}`])
const four = ['app', ...caches(4)]
const five = ['app', ...caches(5)]
const withDb = [...five, 'db', 'e-db']

const get = (c: string, delay: number, kind: PacketSpec['kind'] = 'hit'): PacketSpec => ({ path: ['app', c, 'app'], kind, delay, dur: 1.4 })
const miss = (c: string, delay: number): PacketSpec[] => [get(c, delay, 'err'), { path: ['app', 'db', 'app'], kind: 'req', returnKind: 'res', delay: delay + 1.4, dur: 1.4 }]

export const consistentHashing: Lesson = {
  id: 'consistent-hashing',
  chapter: 'Distributed systems',
  chapterIndex: 5,
  title: 'Le consistent hashing',
  summary: 'Répartir des clés sur des serveurs qui vont et viennent, sans tout déplacer à chaque changement.',
  minutes: 12,
  level: 'Intermédiaire',
  scene: { nodes: hashNodes, edges, labels: [] },
  objectives: [
    { text: 'Pourquoi hash % N casse tout', atStep: 2 },
    { text: 'Le hash ring', atStep: 4 },
    { text: 'Les virtual nodes', atStep: 6 },
    { text: 'Où on le retrouve', atStep: 7 },
  ],
  steps: [
    {
      short: 'Répartir',
      title: 'Quelle clé sur quel serveur ?',
      badge: 'CONCEPT',
      body: [
        'Le cache du catalogue est réparti sur **4 serveurs**. Pour savoir où se trouve `produit:812`, sans annuaire central, on calcule : `hash(clé) % 4`.',
        'Simple, rapide, et les clés se répartissent bien. Tant que le nombre de serveurs ne change pas.',
      ],
      show: four,
      labels: [{ id: 'l-mod', node: 'app', text: 'hash("produit:812") % 4 = 2', tone: 'code', dx: 0, dy: -110 }],
      packets: [get('c1', 0), get('c3', 0.4), get('c2', 0.8), get('c4', 1.2)],
    },
    {
      short: 'Ajouter',
      title: 'On ajoute un serveur… et tout bouge',
      badge: 'PROBLÈME',
      body: [
        'Le trafic grandit, on ajoute un 5e serveur. Désormais `hash(clé) % 5` : pour **80 %** des clés, le résultat change.',
        'Ces clés sont cherchées sur le mauvais serveur, ratent le cache, et **toutes en même temps** tombent sur la base. Retirer un serveur en panne fait pareil.',
      ],
      show: withDb,
      states: { db: { status: 'hot', badge: '80 % des lectures' }, c5: { badge: 'nouveau' } },
      packets: [...miss('c2', 0), ...miss('c5', 0.5), ...miss('c4', 1)],
      metrics: [{ label: 'Clés déplacées', value: 80, unit: '%', tone: 'danger' }],
    },
    {
      short: 'Hash ring',
      title: 'Le hash ring',
      badge: 'CONCEPT',
      body: [
        'On imagine les valeurs de hachage disposées en **cercle**, par exemple de 0 à 2³² − 1 : c’est le **hash ring** (anneau de hachage) du **consistent hashing** (hachage cohérent). On place chaque **serveur** sur le cercle en hachant son nom, et chaque **clé** en hachant la clé.',
        'Une clé appartient au **premier serveur rencontré** en tournant dans le sens des aiguilles d’une montre.',
      ],
      show: four,
      labels: [{ id: 'l-ring', node: 'app', text: 'clé → premier serveur après hash(clé)', tone: 'note', dx: 0, dy: -110 }],
      packets: [get('c1', 0), get('c2', 0.5), get('c3', 1), get('c4', 1.5)],
    },
    {
      short: 'Peu bouge',
      title: 'Ajouter ne déplace qu’une part',
      badge: 'À RETENIR',
      body: [
        'Le nouveau serveur se pose quelque part sur le cercle. Il ne récupère que les clés situées **juste avant lui**, prises à son voisin. Toutes les autres restent où elles sont.',
        'En moyenne, ajouter un serveur à N déplace **1/(N+1)** des clés : 20 % au lieu de 80 %. Retirer un serveur ne déplace que ses propres clés, vers son voisin.',
      ],
      show: withDb,
      states: { c5: { badge: 'nouveau', status: 'ok' } },
      packets: [get('c1', 0), ...miss('c5', 0.4), get('c3', 0.8), get('c4', 1.2)],
      metrics: [
        { label: 'hash % N', value: 80, unit: '%', tone: 'danger' },
        { label: 'Hash ring', value: 20, unit: '%', tone: 'success' },
      ],
    },
    {
      short: 'Inégal',
      title: 'Des arcs inégaux',
      badge: 'PROBLÈME',
      body: [
        'Cinq points posés au hasard sur un cercle ne le découpent pas en cinq parts égales. Un serveur peut hériter d’un arc deux fois plus long que les autres, donc de **deux fois plus de clés**.',
        'Et quand un serveur tombe, toute sa charge part sur **un seul** voisin, qui risque de tomber à son tour.',
      ],
      show: five,
      states: { c2: { status: 'hot', badge: '207 %', load: 1.1 }, c1: { badge: '39 %', load: 0.2 }, c4: { badge: '39 %', load: 0.2 } },
      packets: [get('c2', 0), get('c2', 0.3), get('c3', 0.6), get('c2', 0.9), get('c5', 1.2)],
    },
    {
      short: 'Virtual nodes',
      title: 'Les virtual nodes',
      badge: 'À RETENIR',
      body: [
        'On place chaque serveur **à de nombreux endroits** du cercle, ce sont les **virtual nodes** (nœuds virtuels) : `cache-1#0`, `cache-1#1`… des dizaines à des centaines de points (ici 200 ; Cassandra en met 16 par défaut depuis sa version 4.0, 256 avant). Les arcs se compensent et chaque serveur reçoit presque la même part.',
        'Quand un serveur part, ses clés se répartissent entre **tous** les autres. Et une machine deux fois plus puissante reçoit simplement deux fois plus de points.',
      ],
      show: five,
      states: Object.fromEntries(CACHES.map((c) => [c, { badge: '~100 %', status: 'ok' as const }])),
      packets: CACHES.map((c, i) => get(c, i * 0.35)),
      metrics: [{ label: 'Cache le plus chargé', value: 109, unit: '%', tone: 'success' }],
    },
    {
      short: 'Usages',
      title: 'Où on le retrouve',
      badge: 'ASTUCE',
      body: [
        'Les clients **Memcached** (algorithme ketama), **Cassandra** et **Dynamo** (le système d’Amazon décrit en 2007) pour répartir les partitions, les **load balancers** (répartiteurs de charge) comme **Envoy** qui veulent garder un client sur le même serveur, et les **caches web**, son usage d’origine (Karger et al., 1997). **Redis Cluster**, lui, ne l’utilise pas : il découpe les clés en 16 384 slots fixes.',
        'Pour la réplication, on stocke chaque clé sur les **N serveurs suivants** du hash ring. Variante plus simple à coder : le **rendezvous hashing** (hachage de rendez-vous : chaque clé choisit le serveur au meilleur score).',
      ],
      show: five,
      packets: [get('c2', 0), get('c3', 0.15), get('c4', 0.3)],
      labels: [{ id: 'l-rep', node: 'c3', text: 'replicas : 3 serveurs suivants', tone: 'note', dx: 190, dy: 0 }],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de capacité.'],
      show: five,
      quiz: {
        question: 'Avec un hash ring et des virtual nodes, on passe de **9 à 10** serveurs de cache. Quelle part des clés change de serveur, environ ?',
        choices: ['90 %', '50 %', '10 %', '0 %'],
        answer: 2,
        explanation: 'Le nouveau serveur prend en moyenne sa part : 1/10 des clés, réparties sur tous les anciens grâce aux virtual nodes. Avec hash % N, ce serait près de 90 %.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : ajouter un serveur de cache',
      badge: 'EXERCICE',
      body: [],
      sandbox: hashRing,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur le consistent hashing.'],
      cheatsheet: {
        title: 'Consistent hashing',
        sections: [
          {
            heading: 'Le problème',
            items: ['`hash % N` : changer N déplace presque toutes les clés.', 'Cache vidé d’un coup, base submergée.'],
          },
          {
            heading: 'Le hash ring',
            items: [
              'Le **consistent hashing** (hachage cohérent) hache serveurs et clés sur le même cercle, le **hash ring** (anneau de hachage).',
              'Clé → premier serveur dans le sens horaire.',
              'Ajouter ou retirer déplace ~**1/N** des clés.',
            ],
          },
          {
            heading: 'Virtual nodes',
            items: ['Des dizaines à des centaines de **virtual nodes** (nœuds virtuels) par serveur : charge équilibrée.', 'Un serveur qui part répartit sa charge sur tous.', 'Poids : plus de points pour les grosses machines.'],
          },
          {
            heading: 'Usages',
            items: ['Caches distribués (Memcached), Cassandra, Dynamo, Envoy.', 'Réplication : N serveurs suivants sur le hash ring.', 'Alternative : **rendezvous hashing** (hachage de rendez-vous).'],
          },
        ],
        questions: [
          {
            q: 'Comment répartirais-tu les données d’un cache sur 50 serveurs qui changent souvent ?',
            a: 'Un hash ring avec des virtual nodes : l’ajout ou le retrait d’un serveur ne déplace qu’environ 1/50 des clés, réparties entre tous les autres. Les clients calculent eux-mêmes la position, sans annuaire central.',
          },
          {
            q: 'Pourquoi des virtual nodes ?',
            a: 'Avec un seul point par serveur, les arcs sont très inégaux et un serveur qui tombe reporte toute sa charge sur son voisin. Avec beaucoup de points, la charge est équilibrée et se redistribue sur tous les serveurs.',
          },
        ],
      },
    },
  ],
}
