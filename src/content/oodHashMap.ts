import { Box } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { IsoEdge, PacketSpec } from '../iso/types'
import { hashEdges, hashMapSim, hashNodes } from './sims/hashMapSim'

const edges: IsoEdge[] = [
  ...hashEdges,
  { id: 'e-b1-i1', from: 'b1', to: 'i1', arrow: 'end' },
  { id: 'e-i1-i2', from: 'i1', to: 'i2', arrow: 'end' },
]

const base = ['client', 'table', 'e-client-table']
const withHash = [...base, 'hash', 'e-table-hash']
const withBuckets = [...withHash, 'b0', 'b1', 'b2', 'b3', 'e-table-b0', 'e-table-b1', 'e-table-b2', 'e-table-b3']
const withItem = [...withBuckets, 'i1', 'e-b1-i1']
const full = [...withItem, 'i2', 'e-i1-i2']

const call = (bucket: string, delay: number, kind: 'req' | 'hs' = 'req'): PacketSpec => ({
  path: ['client', 'table', 'hash', 'table', bucket, 'table', 'client'],
  kind,
  returnKind: 'res',
  delay,
  dur: 2.6,
})
const chainCall = (delay: number): PacketSpec => ({
  path: ['client', 'table', 'hash', 'table', 'b1', 'i1', 'i2', 'i1', 'b1', 'table', 'client'],
  kind: 'req',
  returnKind: 'res',
  delay,
  dur: 3.4,
})

export const oodHashMap: Lesson = {
  id: 'ood-hash-map',
  chapter: 'Object-oriented design',
  chapterIndex: 10,
  title: 'Concevoir une hash map',
  summary: 'Deux classes, une hash function, des buckets : le chaînage pour les collisions, et le load factor qui dit quand agrandir la table.',
  minutes: 10,
  level: 'Débutant',
  scene: {
    nodes: [
      ...hashNodes,
      { id: 'i1', shape: 'block', at: [8.5, -1], icon: Box, title: 'Item', subtitle: 'key=13 · value', size: 0.9, height: 0.7 },
      { id: 'i2', shape: 'block', at: [12.5, -1], icon: Box, title: 'Item', subtitle: 'key=21 · value', size: 0.9, height: 0.7 },
    ],
    edges,
    labels: [],
  },
  objectives: [
    { text: 'Cadrer l’exercice : clés, collisions, mémoire', atStep: 0 },
    { text: 'Écrire Item, HashTable et la hash function', atStep: 2 },
    { text: 'Gérer les collisions par chaînage', atStep: 4 },
    { text: 'Savoir quand et comment agrandir la table', atStep: 6 },
  ],
  steps: [
    {
      short: 'Besoins',
      title: 'D’abord, poser les hypothèses',
      badge: 'CONCEPT',
      body: [
        '« Conçois une **hash map** (table de hachage). » En entretien de **object-oriented design** (conception orientée objet), on ne code pas tout de suite : on pose des questions, comme la section « Constraints and assumptions » du System Design Primer.',
        'Les réponses du Primer : les clés sont **des entiers** seulement ; on résout les **collisions** par **chaining** (chaînage) ; on **ignore le load factor** (taux de remplissage) ; les entrées sont valides ; tout tient en mémoire.',
        'Le but : `set(key, value)`, `get(key)` et `remove(key)`, en temps constant en moyenne. On reviendra sur l’hypothèse « pas de load factor » : c’est elle qui casse en premier quand la table grandit.',
      ],
      show: base,
      labels: [{ id: 'l-api', node: 'table', text: 'set(key, value) · get(key) · remove(key)', tone: 'code', dy: -100 }],
      packets: [{ path: ['client', 'table', 'client'], kind: 'req', returnKind: 'res', delay: 0, dur: 1.4 }],
    },
    {
      short: 'Classes',
      title: 'Deux classes : Item et HashTable',
      badge: 'CONCEPT',
      body: [
        'Le Primer s’en tient à deux classes. `Item` porte une paire : `key` et `value`. C’est tout : il ne sait rien de la table.',
        '`HashTable` porte la taille et le tableau : `self.size = size`, puis `self.table = [[] for _ in range(self.size)]`. Chaque case du tableau est un **bucket** (seau), une liste d’`Item`. La table **contient** ses buckets, qui contiennent leurs items : c’est de la **composition**, pas de l’héritage.',
        'Pourquoi une classe `Item` plutôt qu’un simple tuple ? Pour pouvoir **modifier la valeur** d’une clé déjà présente (`item.value = value`), et pour retrouver la clé quand deux items partagent un bucket.',
      ],
      show: withItem,
      focus: ['table', 'i1'],
      labels: [{ id: 'l-item', node: 'i1', text: 'Item(key, value)', tone: 'code', dy: -90 }],
    },
    {
      short: 'Hachage',
      title: 'La hash function : key % size',
      badge: 'CONCEPT',
      body: [
        'La **hash function** (fonction de hachage) transforme une clé en numéro de bucket. Avec des clés entières, le Primer prend la plus simple : `_hash_function(key)` renvoie `key % size`, le reste de la division par la taille.',
        'Dans cet exemple, avec 8 buckets, la clé 13 va dans le bucket `13 % 8 = 5`, la clé 42 dans le bucket 2. Calculer un reste, c’est une opération : on saute directement au bon bucket, sans parcourir les autres.',
        'Le préfixe `_` signale une méthode interne : l’appelant ne choisit jamais le bucket, il donne une clé.',
      ],
      show: withBuckets,
      states: { hash: { badge: '13 % 8 = 5', status: 'ok' } },
      labels: [{ id: 'l-hf', node: 'hash', text: '_hash_function(key) → key % size', tone: 'code', dy: -90 }],
      packets: [call('b2', 0), call('b0', 1.3)],
      loop: 3.5,
    },
    {
      short: 'Méthodes',
      title: 'set, get et remove',
      badge: 'CONCEPT',
      body: [
        'Les trois méthodes du Primer commencent pareil : `hash_index = self._hash_function(key)`, puis on parcourt `self.table[hash_index]`.',
        '`set` : si un item a déjà cette clé, on remplace sa valeur et on s’arrête ; sinon on ajoute `Item(key, value)` au bout du bucket. `get` : on renvoie la valeur de l’item qui a la clé. `remove` : on supprime cet item du bucket avec `del`.',
        'Le **cas limite** : la clé n’existe pas. `get` et `remove` lèvent alors `KeyError(\'Key not found\')`, comme un `dict` Python. À dire en entretien : on aurait pu renvoyer `None`, mais alors impossible de distinguer « absente » de « présente avec la valeur None ».',
      ],
      show: withItem,
      labels: [
        { id: 'l-set', node: 'b1', text: 'set : remplace ou ajoute', tone: 'code', dx: 120, dy: -70 },
        { id: 'l-err', node: 'table', text: 'raise KeyError(\'Key not found\')', tone: 'danger', dy: 95 },
      ],
      packets: [call('b1', 0, 'hs'), { path: ['client', 'table', 'hash', 'table', 'b3', 'table', 'client'], kind: 'req', returnKind: 'err', delay: 1.6, dur: 2.6 }],
    },
    {
      short: 'Collisions',
      title: 'Deux clés, un seul bucket',
      badge: 'PROBLÈME',
      body: [
        'Avec 8 buckets, `13 % 8 = 5` et `21 % 8 = 5` : deux clés différentes tombent dans le même bucket. C’est une **collision**, et elle est inévitable dès qu’il y a plus de clés possibles que de buckets.',
        'Le **chaining** (chaînage) les range simplement l’une derrière l’autre dans la liste du bucket. Voilà pourquoi chaque `Item` garde sa clé : `get` compare `item.key == key` pour trouver le bon.',
        'Une autre famille existe : l’**open addressing** (adressage ouvert), qui cherche une autre case libre dans le tableau. C’est ce que fait le `dict` de CPython, dont le code source préfère l’open addressing au chaînage pour ne pas payer la mémoire des liens.',
      ],
      show: full,
      states: { b1: { title: 'Bucket 5', badge: 'collision', status: 'warn' } },
      labels: [{ id: 'l-coll', node: 'i2', text: '13 % 8 = 21 % 8 = 5', tone: 'code', dy: -90 }],
      packets: [chainCall(0)],
    },
    {
      short: 'Complexité',
      title: 'O(1) en moyenne, O(n) au pire',
      badge: 'À RETENIR',
      body: [
        'Une opération coûte : un calcul de hash, plus la longueur du bucket parcouru. Si les clés se répartissent bien, chaque bucket porte un ou deux items : `get`, `set` et `remove` sont en **O(1)** en moyenne.',
        'La documentation Python le dit pour `dict` : ces temps sont des **cas moyens**, qui supposent une hash function assez bonne pour que les collisions soient rares. Au **pire cas**, si toutes les clés ont le même hash, chaque opération devient **O(n)** : toute la table est dans une seule liste.',
        'Avec `key % size`, ce pire cas est facile à provoquer : des clés toutes multiples de `size` tombent toutes dans le bucket 0.',
      ],
      show: full,
      states: { b1: { title: 'Bucket 5', badge: 'O(longueur)', status: 'warn' } },
      metrics: [
        { label: 'Bucket bien réparti', value: 1, unit: 'item' },
        { label: 'Pire cas (200 clés)', value: 200, unit: 'items', tone: 'danger' },
      ],
      packets: [call('b0', 0), chainCall(1.2)],
    },
    {
      short: 'Load factor',
      title: 'Le load factor et le redimensionnement',
      badge: 'CONCEPT',
      body: [
        'Le **load factor** (taux de remplissage), c’est le nombre de clés divisé par le nombre de buckets. Le Primer l’ignore, mais avec 8 buckets fixes et 200 clés, il vaut 25 : chaque `get` parcourt une liste d’environ 25 items. Le O(1) a disparu.',
        'La solution : **agrandir la table** quand elle se remplit, puis **re-hacher** chaque clé, puisque `key % size` change avec `size`. Le code source de CPython redimensionne le `dict` quand il est rempli aux **deux tiers**, et le fait doubler de taille quand il grandit sans suppressions.',
        'Un redimensionnement déplace toutes les clés : il coûte O(n). La documentation Python parle donc de coût **amorti** : une insertion peut parfois être O(n), mais ce coût se répartit sur toutes les autres. Doubler la taille est la clé : chaque rehash arrive deux fois plus tard que le précédent.',
      ],
      show: full,
      states: { table: { badge: 'load > 2/3 → size × 2', status: 'warn' } },
      labels: [{ id: 'l-lf', node: 'table', text: 'load factor = clés / size', tone: 'code', dy: 95 }],
      packets: [call('b0', 0, 'hs'), call('b1', 0.4, 'hs'), call('b2', 0.8, 'hs'), call('b3', 1.2, 'hs')],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Le pire cas.'],
      show: full,
      quiz: {
        question: 'Table de 8 buckets, `key % size`, chaînage. On insère les clés 0, 8, 16, 24… jusqu’à 792. Combien coûte un `get` ?',
        choices: [
          'O(1) : c’est une hash map',
          'O(n) : les 100 clés sont dans le bucket 0',
          'O(log n) : le bucket est trié',
          'Impossible : la clé 8 a écrasé la clé 0',
        ],
        answer: 1,
        explanation:
          'Toutes ces clés sont des multiples de 8, donc `key % 8 = 0` pour chacune : elles forment une seule chaîne de 100 items. Le chaînage ne perd rien (pas d’écrasement), mais `get` parcourt la liste : c’est le pire cas O(n) que décrit la documentation Python.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : une hash map',
      badge: 'EXERCICE',
      body: [],
      sandbox: hashMapSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Le déroulé type.'],
      cheatsheet: {
        title: 'Hash map',
        sections: [
          {
            heading: 'Questions à poser',
            items: [
              'Quel type de clés ? (le Primer : des entiers seulement)',
              'Comment gérer les collisions ? (le Primer : chaining, chaînage)',
              'Faut-il gérer le load factor (taux de remplissage) ? Les entrées sont-elles valides ? Tout tient-il en mémoire ?',
            ],
          },
          {
            heading: 'Classes et méthodes',
            items: [
              '`Item(key, value)` ; `HashTable(size)` avec `table = [[] for _ in range(size)]`.',
              '`_hash_function(key)` → `key % size`.',
              '`set` remplace ou ajoute ; `get` et `remove` lèvent `KeyError` si la clé manque.',
            ],
          },
          {
            heading: 'Complexité',
            items: [
              'O(1) en moyenne si les clés se répartissent bien.',
              'O(n) au pire : toutes les clés dans le même bucket.',
              'Agrandir et re-hacher : O(n) ponctuel, amorti en doublant la taille.',
            ],
          },
          {
            heading: 'Extensions possibles',
            items: [
              'Clés quelconques : appeler `hash(key)` avant le modulo.',
              'Redimensionner au-delà d’un load factor (CPython : deux tiers).',
              'Open addressing (adressage ouvert) au lieu du chaînage, comme le `dict` de CPython.',
            ],
          },
        ],
        questions: [
          {
            q: 'Pourquoi `get` est-il en O(1) « en moyenne » seulement ?',
            a: 'Parce qu’il parcourt le bucket de la clé. Si les clés sont bien réparties et le load factor borné, ce bucket a un ou deux items. Si toutes les clés tombent dans le même bucket, c’est une liste de n items : O(n). La documentation Python fait la même réserve pour dict.',
          },
          {
            q: 'Quand et comment agrandir la table ?',
            a: 'Quand le load factor dépasse un seuil (CPython : deux tiers), on alloue une table plus grande, typiquement deux fois plus, et on re-hache chaque clé car key % size change. Ce rehash coûte O(n), mais en doublant la taille il reste rare : le coût par insertion est amorti en O(1).',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : coder la hash map',
      badge: 'PRATIQUE',
      body: ['Tu codes `Item` et `HashTable` en Python, avec le chaining et le redimensionnement, et des tests te disent si c’est juste. Puis tu supprimes le redimensionnement pour voir le O(1) disparaître.'],
      practice: {
        goal: 'Tu vois les 9 tests passer au vert, puis le test de temps passer d’une fraction de seconde à plusieurs secondes quand la table ne s’agrandit plus.',
        needs: ['python3'],
        minutes: 25,
        steps: [
          { text: 'Va dans le dossier des exercices et lance les tests sur le squelette `hash_map.py`. Chaque méthode lève `NotImplementedError` : les 9 tests sont en erreur.', code: 'cd lab/ood\npython3 -m unittest test_hash_map -v' },
          { text: 'Ouvre `hash_map.py` dans ton éditeur. Écris `Item`, puis le constructeur de `HashTable` (`size`, `table`, `count`), `_hash_function` et `__len__`. Relance : `test_item` et `test_hash_function` passent.', code: 'python3 -m unittest test_hash_map -v' },
          { text: 'Écris `set`, `get` et `remove` comme dans la leçon : calculer le bucket, le parcourir, comparer `item.key`, et lever `KeyError` si la clé manque. `test_collision_chainage` vérifie que 13 et 21 sont chaînés dans le bucket 5.', code: 'python3 -m unittest test_hash_map -v' },
          { text: 'Ajoute le **load factor** : dans `set`, après un ajout, si `count` dépasse les deux tiers de `size`, appelle `_resize(size * 2)`. `_resize` crée la nouvelle table et y re-hache chaque item. Relance jusqu’à `OK`.', code: 'python3 -m unittest test_hash_map -v' },
          { text: 'Casse exprès : dans `set`, mets en commentaire l’appel à `_resize` (écris `pass` à sa place s’il est seul dans son `if`). La table garde 8 buckets pour 50 000 clés. Relance, puis remets la ligne.', code: 'python3 -m unittest test_hash_map -v' },
        ],
        check: [
          'Avec le squelette : `FAILED (errors=9)`.',
          'Avec ta hash map : `Ran 9 tests in …` puis `OK`, en une fraction de seconde (0,05 s lors du test).',
          'Sans `_resize` : `FAILED (failures=2)`. `test_redimensionnement` affiche `8 != 16`, et `test_complexite` dépasse 1 s (environ 5 s lors du test).',
        ],
        more: [
          'Accepte des clés quelconques, comme des chaînes, en appelant `hash(key)` avant le modulo, et écris le test qui le vérifie.',
          'Après beaucoup de `remove`, la table reste grande. À partir de quel load factor la rétrécirais-tu, sans qu’une alternance d’ajouts et de suppressions la fasse grandir et rétrécir à chaque fois ?',
        ],
      },
    },
  ],
}
