import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { lruEdges, lruNodes, lruSim } from './sims/lruSim'

const base = ['client', 'cache', 'e-client-cache']
const withSearch = [...base, 'search', 'e-cache-search']
const withLookup = [...withSearch, 'lookup', 'e-cache-lookup']
const full = [...withLookup, 'list', 'head', 'tail', 'e-cache-list', 'e-lookup-head', 'e-list-head', 'e-list-tail', 'e-head-tail']

const hit = (delay: number): PacketSpec => ({ path: ['client', 'cache', 'lookup', 'head', 'cache', 'client'], kind: 'req', returnKind: 'hit', delay, dur: 2.4 })
const miss = (delay: number): PacketSpec => ({ path: ['client', 'cache', 'lookup', 'cache', 'search', 'cache', 'client'], kind: 'req', returnKind: 'res', delay, dur: 2.8 })
const evictTail = (delay: number): PacketSpec => ({ path: ['cache', 'list', 'tail'], kind: 'err', delay, dur: 1 })

export const oodLruCache: Lesson = {
  id: 'ood-lru-cache',
  chapter: 'Object-oriented design',
  chapterIndex: 10,
  title: 'Concevoir un LRU cache',
  summary: 'Un dict pour trouver, une liste doublement chaînée pour l’ordre : get et set en O(1), et la queue de la liste comme prochaine victime.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: { nodes: lruNodes, edges: lruEdges, labels: [] },
  objectives: [
    { text: 'Cadrer l’exercice et rappeler LRU', atStep: 1 },
    { text: 'Combiner dict et liste doublement chaînée', atStep: 2 },
    { text: 'Écrire get et set en O(1)', atStep: 4 },
    { text: 'Repérer les cas limites et l’équivalent Python', atStep: 7 },
  ],
  steps: [
    {
      short: 'Besoins',
      title: 'D’abord, poser les hypothèses',
      badge: 'CONCEPT',
      body: [
        '« Conçois un **LRU cache**. » Comme dans la section « Constraints and assumptions » du System Design Primer, on clarifie avant de dessiner des classes.',
        'Les réponses du Primer : on met en cache **les résultats de requêtes web** (la clé est la requête, la valeur ses résultats) ; les entrées sont valides ; tout tient en mémoire. Une capacité fixe, `MAX_SIZE`, borne le nombre d’entrées.',
        'Questions à ajouter en entretien : que renvoie `get` sur une clé absente ? Une mise à jour compte-t-elle comme une utilisation ? Le cache est-il partagé entre plusieurs threads ?',
      ],
      show: withSearch,
      labels: [{ id: 'l-api', node: 'cache', text: 'get(query) → results · set(results, query)', tone: 'code', dy: -100 }],
      packets: [miss(0)],
    },
    {
      short: 'Une structure ?',
      title: 'Rappel LRU : liste seule ou dict seul ?',
      badge: 'PROBLÈME',
      body: [
        'Tu as vu dans la leçon **Cache** qu’un cache plein doit faire de la place : c’est l’**eviction** (éviction). La stratégie **LRU** (Least Recently Used, le moins récemment utilisé) retire l’entrée qu’on n’a pas touchée depuis le plus longtemps. Il faut donc **retrouver** une entrée par sa clé, et **connaître l’ordre** d’usage, les deux rapidement.',
        'Une **liste** dans l’ordre d’usage donne la victime tout de suite (le dernier élément). Mais trouver une requête oblige à la parcourir : la documentation Python donne `x in l` en **O(n)**, et retirer un élément du début ou du milieu aussi.',
        'Un **dict** trouve une requête en **O(1)** en moyenne. Mais si l’on y range la date du dernier accès, trouver la plus ancienne revient à comparer toutes les entrées : O(n) à chaque éviction.',
        'La solution du Primer combine les deux : `self.lookup = {}` associe chaque requête à un **nœud**, et `self.linked_list` range ces nœuds dans l’ordre d’usage.',
      ],
      show: withLookup,
      states: { lookup: { badge: 'O(1) pour trouver' } },
      packets: [{ path: ['client', 'cache', 'lookup', 'cache', 'client'], kind: 'req', returnKind: 'res', delay: 0, dur: 2 }],
    },
    {
      short: 'Classes',
      title: 'Trois classes : Node, LinkedList, Cache',
      badge: 'CONCEPT',
      body: [
        '`Node` porte les résultats d’une requête et le lien vers le nœud suivant. `LinkedList` connaît `head` et `tail`, et offre trois méthodes : `move_to_front(node)`, `append_to_front(node)` et `remove_from_tail()`.',
        '`Cache` **compose** le tout : `MAX_SIZE`, `size`, le dict `lookup` (requête → nœud) et une `LinkedList`. Pas d’héritage : le cache n’« est » pas une liste, il en **utilise** une. L’appelant ne voit que `get` et `set`.',
        'Convention du Primer : la **tête** est l’entrée la plus récente, la **queue** la plus ancienne. Toute la suite en découle.',
      ],
      show: full,
      labels: [
        { id: 'l-lookup', node: 'lookup', text: 'lookup = {}  # query → node', tone: 'code', dy: -90 },
        { id: 'l-list', node: 'list', text: 'head · tail', tone: 'code', dy: 90 },
      ],
    },
    {
      short: 'get',
      title: 'get : trouver, puis remettre en tête',
      badge: 'CONCEPT',
      body: [
        'Le `get(query)` du Primer : `node = self.lookup.get(query)`. Absent ? On renvoie `None` (un miss : l’appelant interroge le service de recherche). Présent ? `self.linked_list.move_to_front(node)`, puis on renvoie `node.results`.',
        'Le point clé : **une lecture compte comme une utilisation**. Si `get` ne déplaçait pas le nœud, l’ordre de la liste serait l’ordre d’insertion : on aurait un cache **FIFO**, qui jette une requête populaire simplement parce qu’elle est arrivée tôt.',
      ],
      show: full,
      states: { head: { badge: 'move_to_front', status: 'ok' } },
      labels: [{ id: 'l-get', node: 'cache', text: 'get(query) → node.results', tone: 'code', dy: -100 }],
      packets: [hit(0), hit(1.4)],
    },
    {
      short: 'set',
      title: 'set : mettre à jour ou insérer, et évincer la queue',
      badge: 'CONCEPT',
      body: [
        'Le `set(results, query)` du Primer a deux branches. Si la requête est **déjà là** : on met à jour `node.results` et on remet le nœud en tête. Pas d’éviction : la taille ne change pas.',
        'Sinon : si `self.size == self.MAX_SIZE`, on retire **la queue**, d’abord du dict (`self.lookup.pop(...)`) puis de la liste (`remove_from_tail()`). Sinon on incrémente `size`. Enfin, on crée le nœud, `append_to_front`, et on l’enregistre dans `lookup`.',
        'Évincer la **tête** serait l’erreur classique : c’est l’entrée qu’on vient d’utiliser.',
      ],
      show: full,
      states: { tail: { badge: 'évincé', status: 'hot' }, head: { badge: 'nouveau', status: 'ok' } },
      packets: [miss(0), evictTail(2.4), { path: ['cache', 'list', 'head'], kind: 'hs', delay: 3, dur: 1 }],
      loop: 4.5,
    },
    {
      short: 'Double chaînage',
      title: 'Pourquoi doublement chaînée',
      badge: 'À RETENIR',
      body: [
        '`move_to_front` doit **décrocher** un nœud du milieu. Avec seulement `next`, il faudrait parcourir la liste pour trouver son prédécesseur : O(n). Le `Node` du Primer ne montre que `next`, et ses méthodes de liste sont laissées vides (`pass`) : à toi de les écrire.',
        'Avec un pointeur `prev` en plus, c’est une **doubly linked list** (liste doublement chaînée) : on relie `prev` et `next` entre eux, on pose le nœud devant `head`. Quelques affectations, quel que soit le nombre d’entrées.',
        'Bilan : le dict trouve le nœud en O(1) en moyenne, la liste le déplace ou retire la queue en O(1). `get` et `set` sont en **O(1)**.',
      ],
      show: full,
      labels: [{ id: 'l-prev', node: 'head', text: 'prev ⇄ next', tone: 'code', dy: -90 }],
      metrics: [
        { label: 'Liste seule (50 entrées)', value: 50, unit: 'étapes', tone: 'danger' },
        { label: 'Dict + liste', value: 4, unit: 'étapes', tone: 'success' },
      ],
      packets: [hit(0), { path: ['cache', 'list', 'tail', 'head'], kind: 'hs', delay: 1.4, dur: 1.4 }],
    },
    {
      short: 'Cas limites',
      title: 'Les cas limites',
      badge: 'PROBLÈME',
      body: [
        '**Le nœud doit connaître sa clé.** Pour évincer, le Primer lit `self.linked_list.tail.query` : sans la requête dans le nœud, impossible de la retirer du dict. Or son `Node(results)` ne la stocke pas. À corriger : `Node(query, results)`.',
        '**L’ordre compte** : on lit la clé de la queue et on la retire du dict avant de détacher le nœud. Et une mise à jour d’une clé existante ne doit jamais évincer.',
        '**Liste vide ou à un seul nœud** : `head` et `tail` sont alors `None`, ou le même nœud. Chaque méthode de la liste doit le gérer. Enfin, si plusieurs threads partagent le cache, un `get` modifie la liste : il faut un **lock** (verrou) autour des deux structures.',
      ],
      show: full,
      states: { tail: { badge: 'tail.query ?', status: 'warn' } },
      labels: [{ id: 'l-node', node: 'tail', text: 'Node(query, results)', tone: 'code', dy: 90 }],
      packets: [evictTail(0), { path: ['cache', 'lookup'], kind: 'err', delay: 0.9, dur: 0.8 }],
    },
    {
      short: 'En Python',
      title: 'Et en Python, sans tout réécrire ?',
      badge: 'ASTUCE',
      body: [
        'La documentation Python présente `OrderedDict` comme plus adapté que `dict` aux réordonnancements fréquents, et donc à l’écriture de caches LRU. Ses recettes de cache font exactement le même geste : `move_to_end(key)` à chaque accès, et `popitem(last=False)` pour retirer **l’entrée la plus ancienne**.',
        'Attention au sens : ici la fin (droite) est le côté récent, l’inverse de la convention du Primer. Ce qui compte, c’est d’ajouter et d’évincer à **deux bouts opposés**.',
        'En entretien, cite-le, puis montre que tu sais construire la structure toi-même : c’est en général ce qu’on attend.',
      ],
      show: full,
      labels: [{ id: 'l-od', node: 'cache', text: 'od.move_to_end(k) · od.popitem(last=False)', tone: 'code', dy: -100 }],
      packets: [hit(0), evictTail(1.3)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Le rôle de chaque structure.'],
      show: full,
      quiz: {
        question: 'Dans le LRU cache, à quoi sert le dict `lookup` ?',
        choices: [
          'À trier les entrées de la plus récente à la plus ancienne',
          'À trouver en O(1) le nœud d’une requête, sans parcourir la liste',
          'À compter les accès de chaque requête',
          'À rien : la liste doublement chaînée suffit',
        ],
        answer: 1,
        explanation:
          'L’ordre d’usage, c’est le travail de la liste. Le dict associe chaque requête à son nœud : `get` le trouve en O(1) en moyenne, et la liste le déplace en tête en O(1). Sans le dict, il faudrait parcourir la liste : O(n).',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : un LRU cache',
      badge: 'EXERCICE',
      body: [],
      sandbox: lruSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Le déroulé type.'],
      cheatsheet: {
        title: 'LRU cache',
        sections: [
          {
            heading: 'Questions à poser',
            items: [
              'Que met-on en cache ? (le Primer : les résultats de requêtes web)',
              'Quelle capacité ? Que renvoie get sur un miss ? Une mise à jour compte-t-elle comme un usage ?',
              'Entrées valides ? Tout en mémoire ? Plusieurs threads ?',
            ],
          },
          {
            heading: 'Classes',
            items: [
              '`Node(query, results)` avec `prev` et `next`.',
              '`LinkedList` : `head`, `tail`, `move_to_front`, `append_to_front`, `remove_from_tail`.',
              '`Cache` : `MAX_SIZE`, `size`, `lookup` (query → node), la liste. Composition, pas d’héritage.',
            ],
          },
          {
            heading: 'Méthodes',
            items: [
              '`get` : lookup, `move_to_front`, renvoie `results` ; `None` si absent.',
              '`set` existant : mettre à jour et remettre en tête.',
              '`set` nouveau, cache plein : retirer la queue du dict puis de la liste, puis `append_to_front`.',
              'get et set en O(1) ; LRU **eviction** (éviction) en queue.',
            ],
          },
          {
            heading: 'Extensions possibles',
            items: [
              'Python : `OrderedDict.move_to_end` et `popitem(last=False)`.',
              'Un TTL par entrée (les recettes `OrderedDict` en montrent un).',
              'Un lock (verrou) pour plusieurs threads ; d’autres politiques (FIFO, LFU).',
            ],
          },
        ],
        questions: [
          {
            q: 'Pourquoi une liste doublement chaînée et pas simplement chaînée ?',
            a: 'Pour décrocher un nœud du milieu en O(1) : avec prev, on relie directement son prédécesseur à son successeur. Avec seulement next, il faudrait parcourir la liste pour trouver le prédécesseur, et move_to_front deviendrait O(n).',
          },
          {
            q: 'Pourquoi le nœud garde-t-il sa clé, alors que le dict la connaît déjà ?',
            a: 'Parce qu’à l’éviction on part de la queue de la liste, pas du dict : il faut lire la clé du nœud de queue pour la retirer du dict. Le code du Primer lit d’ailleurs tail.query.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : coder le LRU cache',
      badge: 'PRATIQUE',
      body: ['Tu codes `Node`, `LinkedList` et `Cache` en Python, et des tests vérifient l’eviction et le O(1). Puis tu remplaces la doubly linked list par une liste Python pour voir la différence.'],
      practice: {
        goal: 'Tu vois les 11 tests passer, dont une comparaison avec `OrderedDict` sur 5 000 opérations, puis le test de temps échouer quand l’ordre d’usage est rangé dans une `list`.',
        needs: ['python3'],
        minutes: 30,
        steps: [
          { text: 'Va dans le dossier des exercices et lance les tests sur le squelette `lru_cache.py`. Chaque méthode lève `NotImplementedError` : les 11 tests sont en erreur.', code: 'cd lab/ood\npython3 -m unittest test_lru_cache -v' },
          { text: 'Ouvre `lru_cache.py`. Écris `Node(query, results)` avec `prev` et `next`, puis `LinkedList`. Dessine les flèches sur papier avant `move_to_front` : le nœud peut être la tête, la queue ou au milieu. Les 3 tests de `TestLinkedList` doivent passer.', code: 'python3 -m unittest test_lru_cache -v' },
          { text: 'Écris `Cache`. `get` remet le nœud en tête. `set` met à jour sans évincer si la requête est déjà là ; sinon, quand `size == MAX_SIZE`, il retire la queue du dict (grâce à `tail.query`) puis de la liste. Relance jusqu’à `OK`.', code: 'python3 -m unittest test_lru_cache -v' },
          { text: 'Casse exprès : colle cette classe à la fin de `lru_cache.py`. Elle remplace ton `Cache` : même dict, mais l’ordre d’usage est une `list`, où `remove` et `insert(0, …)` coûtent O(n).', code: 'class Cache:  # version « list » : à effacer après l’essai\n    def __init__(self, MAX_SIZE):\n        self.MAX_SIZE = MAX_SIZE\n        self.lookup = {}  # query → results\n        self.order = []  # la plus récente en premier\n\n    def get(self, query):\n        if query not in self.lookup:\n            return None\n        self.order.remove(query)\n        self.order.insert(0, query)\n        return self.lookup[query]\n\n    def set(self, results, query):\n        if query in self.lookup:\n            self.order.remove(query)\n        elif len(self.lookup) == self.MAX_SIZE:\n            del self.lookup[self.order.pop()]\n        self.order.insert(0, query)\n        self.lookup[query] = results' },
          { text: 'Relance les tests, puis efface la classe collée.', code: 'python3 -m unittest test_lru_cache -v' },
        ],
        check: [
          'Avec le squelette : `FAILED (errors=11)`.',
          'Avec ton cache : `Ran 11 tests in …` puis `OK` (0,02 s lors du test).',
          'Avec la version `list` : `FAILED (failures=1)`. Seul `test_complexite` échoue, à environ 3 s au lieu de quelques centièmes : le comportement est juste, c’est le coût qui ne l’est pas.',
        ],
        more: [
          'Protège `get` et `set` avec un `threading.Lock`. Pourquoi `get` a-t-il besoin du lock, alors qu’il ne fait que lire ?',
          'Ajoute un TTL par entrée : où ranges-tu l’heure d’expiration, et quand retires-tu une entrée expirée ?',
        ],
      },
    },
  ],
}
