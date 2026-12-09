import { ChevronsUp, Crown, Headset, ListChecks, ListOrdered, PhoneCall, PhoneIncoming, UserCog, Users } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { callCenterSandbox } from './sims/callCenterSim'

const core = ['call', 'center', 'employee', 'e-call-center', 'e-center-employee']
const ranks = [...core, 'operator', 'supervisor', 'director', 'e-op', 'e-sup', 'e-dir', 'rank', 'e-rank']
const states = [...ranks, 'state', 'e-state']
const all = [...states, 'queue', 'e-queue']

const dispatch = (delay: number, to: string): PacketSpec => ({ path: ['call', 'center', 'employee', to], kind: 'req', delay, dur: 1.8 })

export const oodCallCenter: Lesson = {
  id: 'ood-call-center',
  chapter: 'Object-oriented design',
  chapterIndex: 10,
  title: 'Concevoir un centre d’appels',
  summary: 'Modéliser un centre d’appels en classes : une hiérarchie d’employés, l’escalade au rang suivant et une file d’attente quand personne n’est libre.',
  minutes: 14,
  level: 'Intermédiaire',
  scene: {
    nodes: [
      { id: 'call', shape: 'block', at: [-11, 0], icon: PhoneIncoming, title: 'Call', subtitle: 'rank · state', size: 0.9, height: 0.8 },
      { id: 'state', shape: 'slab', at: [-11, 7], icon: ListChecks, title: 'CallState', subtitle: 'enum' },
      { id: 'center', shape: 'block', at: [-4, 0], icon: PhoneCall, title: 'CallCenter', subtitle: 'dispatch_call' },
      { id: 'queue', shape: 'slab', at: [-4, 7], icon: ListOrdered, title: 'Queue (file d’attente)', subtitle: 'deque' },
      { id: 'employee', shape: 'ghost', at: [3, 0], icon: Users, title: 'Employee', subtitle: 'abstract' },
      { id: 'rank', shape: 'slab', at: [3, 7], icon: ChevronsUp, title: 'Rank', subtitle: 'enum' },
      { id: 'operator', shape: 'block', at: [10, -6], icon: Headset, title: 'Operator', size: 0.9, height: 0.8 },
      { id: 'supervisor', shape: 'block', at: [10, 0], icon: UserCog, title: 'Supervisor', size: 0.9, height: 0.8 },
      { id: 'director', shape: 'block', at: [10, 6], icon: Crown, title: 'Director', size: 0.9, height: 0.8 },
    ],
    edges: [
      { id: 'e-call-center', from: 'call', to: 'center', arrow: 'end' },
      { id: 'e-center-employee', from: 'center', to: 'employee', arrow: 'end' },
      { id: 'e-queue', from: 'center', to: 'queue', arrow: 'both' },
      { id: 'e-state', from: 'call', to: 'state', arrow: 'none' },
      { id: 'e-rank', from: 'employee', to: 'rank', arrow: 'none' },
      { id: 'e-op', from: 'operator', to: 'employee', style: 'dashed', arrow: 'end' },
      { id: 'e-sup', from: 'supervisor', to: 'employee', style: 'dashed', arrow: 'end' },
      { id: 'e-dir', from: 'director', to: 'employee', style: 'dashed', arrow: 'end' },
    ],
    labels: [],
  },
  objectives: [
    { text: 'Clarifier les besoins avant de dessiner des classes', atStep: 0 },
    { text: 'Une abstract class et trois sous-classes', atStep: 2 },
    { text: 'Écrire `dispatch_call` et l’escalade', atStep: 4 },
    { text: 'Choisir la structure de la file d’attente', atStep: 6 },
  ],
  steps: [
    {
      short: 'Besoins',
      title: 'Clarifier les besoins',
      badge: 'PROBLÈME',
      body: [
        'L’interviewer dit seulement : « Conçois un centre d’appels. » Avant toute classe, on pose des questions. Le System Design Primer liste ses **constraints and assumptions** (contraintes et hypothèses) :',
        'Trois niveaux d’employés : **operator**, **supervisor**, **director**. Les operators reçoivent toujours l’appel en premier. Si aucun n’est libre, ou s’il ne sait pas traiter l’appel, l’appel passe aux supervisors, puis aux directors. Les directors savent traiter tous les appels. Si personne ne peut répondre, l’appel est **mis en attente**.',
        'Ce qui est hors sujet : pas d’appels « VIP » qui doublent la file, et les entrées sont supposées valides. Écrire ces limites, c’est réduire le problème à ce qu’on peut coder en 45 minutes.',
      ],
      show: ['call', 'center', 'e-call-center'],
      packets: [{ path: ['call', 'center'], kind: 'req', delay: 0, dur: 1 }],
    },
    {
      short: 'Classes',
      title: 'Les classes en un coup d’œil',
      badge: 'CONCEPT',
      body: [
        'On cherche les **noms** du problème : un appel (`Call`), des employés (`Employee`), le centre qui les répartit (`CallCenter`). Les **verbes** deviennent des méthodes : `dispatch_call`, `take_call`, `escalate_call`, `complete_call`.',
        'Deux **enums** (énumérations) fixent les valeurs permises : `Rank` (OPERATOR, SUPERVISOR, DIRECTOR) et `CallState` (READY, IN_PROGRESS, COMPLETE). Sur le schéma, un trait plein est une **composition** (le centre contient ses employés et sa file), un pointillé une **inheritance** (héritage).',
      ],
      show: all,
      labels: [{ id: 'l-center', node: 'center', text: 'CallCenter(operators, supervisors, directors)', tone: 'code', dy: -95 }],
    },
    {
      short: 'Employee',
      title: 'Une abstract class Employee',
      badge: 'CONCEPT',
      body: [
        'Operator, Supervisor et Director partagent presque tout : un identifiant, un nom, un rang, l’appel en cours (`self.call`, `None` s’il est libre) et le lien vers le centre. Le Primer met ce tronc commun dans `Employee`, une **abstract class** (classe abstraite) déclarée avec `metaclass=ABCMeta`.',
        'Une seule méthode change d’une sous-classe à l’autre : `escalate_call`, marquée `@abstractmethod`. D’après la documentation Python, une classe qui a une méthode abstraite non redéfinie ne peut pas être instanciée : impossible de créer un `Employee` « tout court ».',
        '`take_call` et `complete_call` restent dans la classe mère : elles sont identiques pour tous les rangs.',
      ],
      show: ranks,
      focus: ['employee', 'operator', 'supervisor', 'director'],
      labels: [{ id: 'l-abs', node: 'employee', text: '@abstractmethod escalate_call()', tone: 'code', dy: -95 }],
    },
    {
      short: 'Call',
      title: 'L’appel et son CallState',
      badge: 'CONCEPT',
      body: [
        'Un `Call` porte le rang requis (`rank`), l’employé qui le traite et son état. `CallState` en fait une petite **state machine** (machine à états) : `READY` à la création, `IN_PROGRESS` quand un employé le prend (`take_call`), `COMPLETE` quand il raccroche (`complete_call`).',
        'L’escalade le **remet** à `READY` : l’appel redevient disponible pour le rang suivant. Avec un enum plutôt qu’une chaîne de caractères, une faute de frappe sur un état devient une erreur visible au lieu d’un état fantôme.',
      ],
      show: states,
      focus: ['call', 'state'],
      labels: [{ id: 'l-state', node: 'state', text: 'READY → IN_PROGRESS → COMPLETE', tone: 'code', dy: -80 }],
    },
    {
      short: 'dispatch_call',
      title: 'dispatch_call : du rang de l’appel vers le haut',
      badge: 'CONCEPT',
      body: [
        '`dispatch_call(call)` cherche un employé libre au rang de l’appel. S’il n’en trouve pas, il essaie le rang au-dessus : un appel d’operator peut aller à un supervisor, puis à un director. Le Primer l’écrit en trois `if` successifs, avec `employee is None` comme condition de repli.',
        'L’aide `_dispatch_call(call, employees)` parcourt la liste et donne l’appel au premier dont `employee.call is None`. C’est O(n) sur le nombre d’employés du rang : correct pour quelques dizaines de personnes. Si personne n’est libre, l’appel part dans `queued_calls`.',
      ],
      show: all,
      focus: ['center', 'employee'],
      labels: [{ id: 'l-disp', node: 'center', text: 'dispatch_call(call) → None', tone: 'code', dy: -95 }],
      states: { operator: { badge: 'occupé', status: 'hot' } },
      packets: [dispatch(0, 'supervisor'), dispatch(2, 'supervisor')],
      loop: 4,
    },
    {
      short: 'Escalade',
      title: 'Escalader au rang suivant',
      badge: 'CONCEPT',
      body: [
        'Un operator qui ne sait pas traiter l’appel appelle `escalate_call()`. Chaque sous-classe sait quel est le rang suivant : l’Operator passe l’appel au rang SUPERVISOR, le Supervisor au rang DIRECTOR. Le travail commun est dans `_escalate_call()` : remettre l’appel à `READY`, libérer l’employé, et prévenir le centre (`notify_call_escalated`).',
        'Le Director, lui, **lève une exception** : d’après les hypothèses, il sait tout traiter. C’est du **polymorphism** (polymorphisme) : le centre appelle `escalate_call()` sans savoir quel rang il a en face.',
      ],
      show: all,
      focus: ['operator', 'supervisor', 'director'],
      states: { director: { badge: 'raise', status: 'warn' } },
      packets: [
        { path: ['operator', 'employee', 'center', 'employee', 'supervisor'], kind: 'hs', delay: 0, dur: 2.4 },
      ],
      loop: 3.5,
    },
    {
      short: 'File',
      title: 'La file d’attente',
      badge: 'CONCEPT',
      body: [
        'Quand personne n’est libre, le Primer range l’appel dans `self.queued_calls = deque()`. Une **queue** (file d’attente) doit être FIFO : le premier arrivé est le premier servi.',
        'Pourquoi pas une `list` ? La documentation Python précise qu’une `deque` ajoute et retire aux deux bouts en O(1) environ, alors que `list.pop(0)` et `list.insert(0, x)` déplacent tous les éléments : O(n). Le wiki TimeComplexity de python.org donne aussi O(1) pour `append` et `popleft` sur une deque, O(n) pour `pop` au milieu d’une liste.',
        'Il reste à **vider** la file : le Primer déclare `dispatch_queued_call_to_newly_freed_employee(call, employee)` sans l’écrire. Quand un employé raccroche, il doit reprendre le plus ancien appel qu’il sait traiter.',
      ],
      show: all,
      focus: ['queue', 'center'],
      states: { queue: { badge: '3 en attente', status: 'warn' } },
      labels: [{ id: 'l-q', node: 'queue', text: 'append(call) · popleft()', tone: 'code', dy: -80 }],
      packets: [
        { path: ['call', 'center', 'queue'], kind: 'err', delay: 0, dur: 1.4 },
        { path: ['queue', 'center', 'employee', 'operator'], kind: 'req', delay: 1.8, dur: 1.8 },
      ],
      loop: 4,
    },
    {
      short: 'Cas limites',
      title: 'Les cas limites',
      badge: 'ASTUCE',
      body: [
        'Un rang invalide : `dispatch_call` lève `ValueError`. Un director qui escalade : exception, puisqu’il n’a pas de rang au-dessus. Un employé qui raccroche alors que des appels attendent : il doit les reprendre, sinon la file ne se vide jamais.',
        'Le code du Primer est un **squelette**, et une relecture attentive y trouve des incohérences : `Supervisor` et `Director` appellent `super(Operator, self).__init__`, aucun constructeur de sous-classe ne transmet `call_center` à `Employee`, et l’escalade modifie `call.level` alors que `Call` stocke `call.rank`. En entretien, les relever vaut des points : c’est montrer qu’on lit le code comme on le testerait.',
        'Extensions à proposer : des appels VIP (une file par priorité), un temps d’attente estimé, des compétences (langue, produit) en plus du rang.',
      ],
      show: all,
      states: { director: { badge: 'pas de rang au-dessus', status: 'warn' } },
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un operator libre, un appel de rang SUPERVISOR.'],
      show: all,
      quiz: {
        question: 'Les deux supervisors sont occupés, un operator et le director sont libres. Un appel de rang SUPERVISOR arrive. Que fait `dispatch_call` dans la version du Primer ?',
        choices: [
          'Il le donne à l’operator libre, le plus proche',
          'Il le donne au director',
          'Il le met en file jusqu’à ce qu’un supervisor se libère',
          'Il lève une exception',
        ],
        answer: 1,
        explanation:
          'On part du rang de l’appel et on ne descend jamais : un operator ne sait pas traiter un appel de supervisor. Aucun supervisor n’est libre, donc `employee is None` et l’appel monte au director. La file n’intervient que si le director est occupé lui aussi.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le standard téléphonique',
      badge: 'EXERCICE',
      body: [],
      sandbox: callCenterSandbox,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel pour concevoir un centre d’appels.'],
      cheatsheet: {
        title: 'Concevoir un centre d’appels',
        sections: [
          {
            heading: 'Questions à poser',
            items: [
              'Quels rangs d’employés ? Qui reçoit l’appel en premier ?',
              'Que se passe-t-il si personne n’est libre ? (une file)',
              'Faut-il gérer des appels prioritaires (VIP) ?',
              'Les entrées sont-elles valides ?',
            ],
          },
          {
            heading: 'Classes',
            items: [
              '`Employee` : abstract class (classe abstraite), `escalate_call` abstraite.',
              '`Operator`, `Supervisor`, `Director` : inheritance (héritage), chacun connaît le rang suivant.',
              '`Call` : `rank`, `state`, `employee`.',
              'Enums (énumérations) `Rank` et `CallState`.',
            ],
          },
          {
            heading: 'Méthodes clés',
            items: [
              '`dispatch_call(call)` : rang de l’appel, puis rangs au-dessus, sinon en file.',
              '`_dispatch_call` : premier employé libre, O(n) sur le rang.',
              '`escalate_call()` : polymorphism (polymorphisme) ; le director lève une exception.',
              'Queue (file d’attente) : `deque`, `append` et `popleft` en O(1).',
            ],
          },
          {
            heading: 'Extensions',
            items: ['Une file par priorité pour les VIP.', 'Compétences (langue, produit) en plus du rang.', 'Temps d’attente estimé annoncé à l’appelant.'],
          },
        ],
        questions: [
          {
            q: 'Pourquoi une abstract class plutôt que trois classes indépendantes ?',
            a: 'Les trois rangs partagent les attributs et `take_call` / `complete_call`. Seule l’escalade change. On met le tronc commun dans `Employee`, on rend `escalate_call` abstraite, et le centre manipule des `Employee` sans connaître leur rang exact.',
          },
          {
            q: 'Comment la file se vide-t-elle ?',
            a: 'Quand un employé raccroche, `complete_call` prévient le centre, qui lui donne le plus ancien appel en attente qu’il sait traiter. Avec une `deque`, retirer en tête est O(1) ; avec `list.pop(0)`, c’est O(n).',
          },
          {
            q: 'Et si l’interviewer ajoute des appels VIP ?',
            a: 'Une file par niveau de priorité, consultées dans l’ordre, ou un tas (`heapq`) trié par priorité puis par heure d’arrivée. Il faut alors éviter qu’un appel normal attende indéfiniment.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : coder le centre d’appels',
      badge: 'PRATIQUE',
      body: ['Tu codes les appels, les employés et le `CallCenter` en Python, et des tests vérifient la distribution, l’escalade et la file. Puis tu remplaces la `deque` par une `list` pour voir le coût de `pop(0)`.'],
      practice: {
        goal: 'Tu vois les 14 tests passer, puis 250 000 appels mis en file et servis passer d’une fraction de seconde à plusieurs secondes avec une `list`.',
        needs: ['python3'],
        minutes: 35,
        steps: [
          { text: 'Va dans le dossier des exercices et lance les tests sur le squelette `call_center.py`. Seuls les enums `Rank` et `CallState` sont écrits : les 14 tests sont en erreur.', code: 'cd lab/ood\npython3 -m unittest test_call_center -v' },
          { text: 'Ouvre `call_center.py`. Écris `Call`, puis `Employee` : rends-la abstraite (`@abstractmethod` sur `escalate_call`) et écris `take_call`, `complete_call` et `_escalate_call`. Chaque sous-classe passe son rang à `super().__init__`, et non à `super(Operator, self)` comme dans le Primer.', code: 'python3 -m unittest test_call_center -v' },
          { text: 'Écris le constructeur de `CallCenter` (il renseigne `call_center` de chaque employé) et `dispatch_call` : partir du rang de l’appel et monter, sans jamais descendre. Le code du Primer donne un appel DIRECTOR à un supervisor libre : `test_ne_descend_jamais` le repère.', code: 'python3 -m unittest test_call_center -v' },
          { text: 'Écris la queue : `dispatch_queued_call_to_newly_freed_employee` donne à l’employé libéré le plus ancien appel qu’il sait traiter ; `notify_call_completed` et `notify_call_escalated` l’appellent. Relance jusqu’à `OK`.', code: 'python3 -m unittest test_call_center -v' },
          { text: 'Casse exprès : dans `call_center.py`, remplace `deque()` par `[]`, et `popleft()` par `pop(0)` si tu l’utilises. Relance, puis remets la `deque`.', code: 'python3 -m unittest test_call_center -v' },
        ],
        check: [
          'Avec le squelette : `FAILED (errors=14)`.',
          'Avec ton centre : `Ran 14 tests in …` puis `OK` (0,23 s lors du test).',
          'Avec une `list` : `FAILED (failures=1)`. Seul `test_complexite` échoue, à environ 4 s au lieu de 0,2 s : retirer la tête d’une `list` décale tous les appels qui attendent.',
        ],
        more: [
          'Ajoute des appels VIP : une `deque` par priorité. Écris le test qui vérifie qu’un appel VIP passe devant, mais pas devant un autre VIP arrivé plus tôt.',
          'Un appel escaladé attend-il derrière les autres, ou passe-t-il devant ? Choisis, et écris le test qui fixe ce choix.',
        ],
      },
    },
  ],
}
