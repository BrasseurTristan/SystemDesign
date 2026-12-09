import { Laptop } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { ticketEdges, ticketNodes, ticketSandbox } from './sims/ticketSim'

const direct = ticketEdges(false)
const withRoom = ticketEdges(true)

const base = ['users', 'l-users', 'app', 'db', 'e-users-app', 'e-app-db']
const withPsp = [...base, 'psp', 'e-app-psp']
const queued = ['users', 'l-users', 'room', 'app', 'db', 'psp', 'e-users-room', 'e-room-app', 'e-app-db', 'e-app-psp']
const full = [...queued, 'cache', 'e-app-cache']

const pick = (delay: number, entry: string[] = ['users', 'app']): PacketSpec => ({
  path: [...entry, 'db', 'app', 'users'],
  kind: 'req',
  returnKind: 'res',
  delay,
  dur: 2.2,
})
const viaRoom = ['users', 'room', 'app']
const map = (delay: number): PacketSpec => ({ path: ['app', 'cache', 'app'], kind: 'hs', returnKind: 'hit', delay, dur: 0.9 })
const pay = (delay: number): PacketSpec => ({ path: ['app', 'psp', 'app'], kind: 'hs', delay, dur: 1.2 })
const flood = (delay: number): PacketSpec => ({ path: ['users', 'app'], kind: 'err', delay, dur: 0.9, stopAt: 0.9 })

export const ticketing: Lesson = {
  id: 'ticketing',
  chapter: 'Études de cas',
  chapterIndex: 9,
  title: 'Concevoir une billetterie',
  summary: 'Une vente flash de places numérotées : absorber le pic, réserver sans jamais vendre deux fois la même place.',
  minutes: 18,
  level: 'Avancé',
  scene: {
    // La scène réunit toutes les arêtes possibles ; chaque étape choisit les siennes.
    nodes: ticketNodes,
    edges: [...direct, ...withRoom.filter((e) => !direct.some((d) => d.id === e.id))],
    labels: [{ id: 'l-users', node: 'users', text: 'fans', icon: Laptop, dy: 80 }],
  },
  objectives: [
    { text: 'Cadrer : requirements, estimations, API', atStep: 2 },
    { text: 'Absorber le pic avec une waiting room', atStep: 4 },
    { text: 'Ne jamais vendre deux fois la même place', atStep: 7 },
    { text: 'Réserver, expirer, payer une seule fois', atStep: 9 },
  ],
  steps: [
    {
      short: 'Exigences',
      title: 'D’abord, poser les requirements',
      badge: 'CONCEPT',
      body: [
        '« Conçois la billetterie d’un concert : des places numérotées, mises en vente à 10 h précises. » On clarifie avant de dessiner.',
        '**Functional requirements** (exigences fonctionnelles) : voir la carte de la salle avec les places libres ; choisir une place et la garder le temps de payer ; payer ; recevoir son billet.',
        '**Non-functional requirements** (exigences non fonctionnelles) : **jamais deux billets pour la même place**, même sous une charge énorme ; tenir le pic de l’ouverture ; rester équitable entre les fans. Ici, la cohérence passe avant la disponibilité : mieux vaut refuser une réservation que vendre une place deux fois.',
      ],
      show: base,
      packets: [pick(0)],
    },
    {
      short: 'Estimations',
      title: 'Les ordres de grandeur',
      badge: 'CONCEPT',
      body: [
        'Hypothèses de l’exercice : **20 000 places** et **200 000 fans** qui arrivent dans la première minute, soit environ **3 300 arrivées/s**. Si chacun charge la carte et clique une dizaine de fois, on dépasse **30 000 requêtes/s** pendant quelques minutes, puis presque plus rien.',
        'Les écritures, elles, sont rares : au plus 20 000 ventes, plus les réservations abandonnées. Le problème n’est donc pas le volume d’écritures, mais **la concurrence** : des milliers de fans visent les mêmes bonnes places à la même seconde.',
        'La carte de la salle est petite (dans l’exercice, 20 000 places × quelques octets d’état, moins d’un mégaoctet) et lue par tout le monde.',
      ],
      show: base,
      packets: [flood(0), flood(0.2), flood(0.4), pick(0.8)],
      metrics: [
        { label: 'Fans', value: 200000 },
        { label: 'Places', value: 20000 },
        { label: 'Pic', value: 30000, unit: 'req/s', highlight: true },
      ],
    },
    {
      short: 'API',
      title: 'L’API et les données',
      badge: 'CONCEPT',
      body: [
        'Trois **endpoints** (points d’entrée) : `GET /events/{id}/seats` pour la carte ; `POST /events/{id}/holds` pour réserver une place ; `POST /orders` pour payer et confirmer, avec une `Idempotency-Key`.',
        'Une table `seats` porte l’état de chaque place : `event_id`, `seat_id`, `status` (`free`, `held`, `sold`), `held_by`, `held_until`. Une ligne par place : c’est **cette ligne** que deux acheteurs vont se disputer.',
      ],
      show: withPsp,
      labels: [
        { id: 'l-hold', node: 'app', text: 'POST /events/42/holds { seat: "B-17" }', tone: 'code', dy: -110 },
        { id: 'l-row', node: 'db', text: 'B-17 · free → held → sold', tone: 'code', dy: 95 },
      ],
      packets: [pick(0), pay(2.4)],
    },
    {
      short: 'Le pic',
      title: '10 h 00 min 00 s',
      badge: 'PROBLÈME',
      body: [
        'Tous les fans cliquent à la même seconde. L’API reçoit en un instant ce qu’elle sert d’habitude en une heure : les files de requêtes débordent, les **timeouts** (délais dépassés) se multiplient, et chaque fan qui recharge la page ajoute encore de la charge.',
        'L’**autoscaling** aide peu ici : démarrer de nouvelles machines prend du temps, et le pic est déjà là. Et ajouter des serveurs d’API ne crée pas de places : au bout de la chaîne, c’est la même base qui arbitre.',
      ],
      show: base,
      states: { app: { badge: '503', status: 'hot', load: 1.4 } },
      packets: [flood(0), flood(0.15), flood(0.3), flood(0.45), flood(0.6), flood(0.75)],
    },
    {
      short: 'Waiting room',
      title: 'La waiting room',
      badge: 'CONCEPT',
      body: [
        'On fait patienter les fans **avant** l’API, dans une **virtual waiting room** (file d’attente virtuelle). Chez Cloudflare, elle se règle avec deux seuils : un nombre d’**utilisateurs actifs** simultanés et un nombre de **nouveaux utilisateurs par minute**. Au-delà, les visiteurs sont mis en file, et entrent quand une place se libère.',
        'L’ordre d’entrée est un choix : **FIFO** (premier arrivé, premier servi, suivi par un cookie) ou **aléatoire**. Pour un événement planifié, Cloudflare propose une **pre-queue** (file d’avant-ouverture) dont l’ordre peut être tiré au sort à l’ouverture : arriver à 9 h 59 min 59 s ne donne plus d’avantage, c’est une loterie.',
        'La page d’attente affiche un temps estimé et se rafraîchit toute seule (toutes les 20 secondes chez Cloudflare). L’API ne voit plus que le débit qu’elle sait servir : c’est du **load shedding** (délestage) poli.',
      ],
      show: queued,
      states: { room: { badge: 'FIFO', status: 'ok' }, app: { badge: '80 %', status: 'ok', load: 0.8 } },
      packets: [pick(0, viaRoom), pick(0.8, viaRoom), pick(1.6, viaRoom)],
    },
    {
      short: 'Cache',
      title: 'La carte de la salle en cache',
      badge: 'ASTUCE',
      body: [
        'La carte est lue par tous les fans admis, et change à chaque réservation. On la sert depuis un **cache** (voir la leçon sur le cache), recalculé toutes les secondes ou à chaque changement : la base n’encaisse plus ces lectures.',
        'Conséquence : la carte a **quelques secondes de retard**. Un fan peut cliquer sur une place affichée libre qui vient d’être prise. Ce n’est pas grave **à condition que la base, et elle seule, décide** : le cache sert à afficher, jamais à autoriser une vente.',
      ],
      show: full,
      states: { cache: { badge: 'carte · 1 s', status: 'ok' } },
      packets: [map(0), map(0.4), map(0.8), pick(1.4, viaRoom)],
    },
    {
      short: 'Race',
      title: 'Deux fans, une place',
      badge: 'PROBLÈME',
      body: [
        'L’idée naïve : `SELECT status FROM seats WHERE seat_id = \'B-17\'`, puis, si c’est `free`, `UPDATE seats SET status = \'held\'`. Deux requêtes.',
        'Alice et Bob cliquent sur B-17 à la même milliseconde. Les deux `SELECT` lisent `free`, les deux `UPDATE` passent : la place est vendue deux fois. C’est une **race condition** (situation de concurrence) : le résultat dépend de l’ordre d’arrivée de requêtes simultanées.',
        'Le niveau d’isolation par défaut de PostgreSQL, **Read Committed**, ne l’empêche pas : chaque requête voit les données validées au moment où elle démarre, et rien ne lie le `SELECT` à l’`UPDATE` qui suit.',
      ],
      show: full,
      states: { db: { badge: 'B-17 × 2', status: 'hot' } },
      labels: [{ id: 'l-race', node: 'db', text: 'SELECT → free · SELECT → free · UPDATE · UPDATE', tone: 'danger', dy: 95 }],
      packets: [pick(0, viaRoom), pick(0.1, viaRoom)],
    },
    {
      short: 'Verrous',
      title: 'Verrou pessimiste ou optimiste',
      badge: 'CONCEPT',
      body: [
        '**Pessimistic locking** (verrou pessimiste) : `SELECT … FOR UPDATE` verrouille la ligne jusqu’à la fin de la transaction. Le second acheteur attend, puis relit la ligne à jour : il voit `held` et renonce. Ces verrous ne bloquent pas les simples lectures, seulement ceux qui veulent écrire ou verrouiller la même ligne.',
        '**Optimistic locking** (verrou optimiste) : on fusionne la vérification et l’écriture, `UPDATE seats SET status = \'held\' … WHERE seat_id = \'B-17\' AND status = \'free\'`. En Read Committed, si une autre transaction a modifié la ligne entre-temps, PostgreSQL attend sa fin puis **réévalue la condition** sur la nouvelle version : 0 ligne modifiée, la place est prise, on propose une autre place. En Repeatable Read, la même collision provoque une erreur de sérialisation : il faut rejouer la transaction.',
        'Pour plusieurs places d’un coup, on les verrouille **toujours dans le même ordre** (par `seat_id`) : PostgreSQL le recommande contre les **deadlocks** (interblocages), qu’il détecte en annulant l’une des transactions. Et pour « la meilleure place libre », `FOR UPDATE SKIP LOCKED` saute les lignes déjà verrouillées au lieu d’attendre.',
      ],
      show: full,
      states: { db: { badge: '1 ligne modifiée', status: 'ok' } },
      labels: [{ id: 'l-cond', node: 'db', text: 'UPDATE … WHERE status = \'free\' → 1 / 0', tone: 'code', dy: 95 }],
      packets: [pick(0, viaRoom), { path: [...viaRoom, 'db', 'app', 'users'], kind: 'req', returnKind: 'err', delay: 0.15, dur: 2.2 }],
    },
    {
      short: 'Hold',
      title: 'Réserver le temps de payer',
      badge: 'CONCEPT',
      body: [
        'Payer prend quelques minutes. Si la place reste affichée libre pendant ce temps, d’autres la choisissent, et l’un d’eux découvre l’échec au moment de payer. On pose donc un **hold** (réservation temporaire) : la place passe à `held`, avec `held_until = now() + 10 min`.',
        'Avec Redis, `SET hold:42:B-17 <jeton> NX EX 600` fait la même chose en une commande : `NX` n’écrit que si la clé n’existe pas, `EX` fixe une expiration en secondes, et la clé disparaît d’elle-même. Redis conseille un jeton aléatoire, et de ne supprimer la clé que si elle contient encore ce jeton, pour ne pas effacer le hold d’un autre après une expiration. La documentation de Redis présente ce verrou simple comme déconseillé face à Redlock : ici, la base reste l’arbitre final.',
        'Le **TTL** (durée de vie) est un compromis. Trop court, le fan n’a pas le temps de payer. Trop long, chaque fan qui ferme l’onglet bloque une place que des milliers d’autres attendent. À l’expiration, la place redevient `free` et réapparaît sur la carte.',
      ],
      show: full,
      states: { db: { badge: 'held · 10 min', status: 'warn' } },
      labels: [{ id: 'l-ttl', node: 'db', text: 'held_until = 10:07', tone: 'code', dy: 95 }],
      packets: [pick(0, viaRoom), pay(2.4)],
    },
    {
      short: 'Paiement',
      title: 'Confirmer, une seule fois',
      badge: 'À RETENIR',
      body: [
        'Le paiement passe par le **payment provider** (prestataire de paiement) avec une **idempotency key** (clé d’idempotence) liée à la commande, comme dans la leçon « Débiter une seule fois » : un double clic ou un **retry** ne débite pas deux fois.',
        'À la confirmation, encore un `UPDATE` conditionnel : `SET status = \'sold\' WHERE seat_id = … AND held_by = :moi AND held_until > now()`. Si le hold a expiré et que la place est repartie, 0 ligne : on rembourse ou on annule l’autorisation, plutôt que de vendre la place deux fois.',
        'Pour réduire ce cas, on peut ne capturer le paiement qu’après la confirmation de la place (**authorization** puis **capture**).',
      ],
      show: full,
      states: { db: { badge: 'sold', status: 'ok' }, psp: { badge: 'Idempotency-Key', status: 'ok' } },
      packets: [pay(0), { path: ['app', 'db', 'app'], kind: 'hs', delay: 1.3, dur: 0.9 }],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['La question piège de cet entretien.'],
      show: full,
      quiz: {
        question: 'On a mis une waiting room qui n’admet que 3 000 fans par minute. Peut-on garder « SELECT, puis UPDATE si libre » ?',
        choices: [
          'Oui : avec moins de monde, il n’y a plus de collisions',
          'Non : moins de collisions, mais deux requêtes simultanées peuvent encore lire « free » toutes les deux',
          'Oui, si la carte est servie depuis le cache',
          'Oui, en passant en Read Committed',
        ],
        answer: 1,
        explanation:
          'La waiting room réduit la concurrence, elle ne la supprime pas : des centaines de fans admis visent encore les mêmes places. Seule une opération atomique en base (UPDATE … WHERE status = \'free\', ou SELECT … FOR UPDATE) garantit qu’un seul gagne. Read Committed est déjà le niveau par défaut de PostgreSQL et ne lie pas le SELECT à l’UPDATE.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : la vente flash',
      badge: 'EXERCICE',
      body: [],
      sandbox: ticketSandbox,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Le déroulé type, en 45 minutes.'],
      cheatsheet: {
        title: 'Billetterie (vente flash)',
        sections: [
          {
            heading: 'Cadrage',
            items: [
              'Places numérotées : jamais deux billets pour la même place.',
              'Pic énorme et bref à l’ouverture ; peu d’écritures, beaucoup de concurrence.',
              '`GET …/seats` · `POST …/holds` · `POST /orders` + `Idempotency-Key`.',
            ],
          },
          {
            heading: 'Absorber le pic',
            items: [
              '**Virtual waiting room** (file d’attente virtuelle) : seuils d’utilisateurs actifs et de nouveaux par minute.',
              'FIFO, ou pre-queue tirée au sort à l’ouverture.',
              'Carte de la salle en **cache**, quelques secondes de retard : pour afficher, jamais pour décider.',
            ],
          },
          {
            heading: 'Ne pas survendre',
            items: [
              'Lire puis écrire = **race condition** (situation de concurrence).',
              'Optimiste : `UPDATE … WHERE status = \'free\'`, 0 ligne = place prise.',
              'Pessimiste : `SELECT … FOR UPDATE` ; plusieurs places dans un ordre fixe contre les **deadlocks** (interblocages).',
              '`SKIP LOCKED` pour « la meilleure place libre ».',
            ],
          },
          {
            heading: 'Hold et paiement',
            items: [
              '**Hold** (réservation temporaire) avec **TTL** (durée de vie) de quelques minutes : `held_until`, ou Redis `SET … NX EX`.',
              'À l’expiration, la place repart en vente.',
              'Confirmation conditionnelle : `held_by = moi AND held_until > now()`.',
              'Paiement idempotent, voir « Débiter une seule fois ».',
            ],
          },
        ],
        questions: [
          {
            q: 'Verrou pessimiste ou optimiste pour réserver une place ?',
            a: 'Les deux sont corrects. L’UPDATE conditionnel (optimiste) fait une seule requête et ne garde aucun verrou au-delà de l’écriture : idéal quand chaque acheteur vise une place précise. SELECT … FOR UPDATE (pessimiste) convient quand il faut lire puis décider dans la même transaction, par exemple plusieurs places contiguës ; on verrouille alors dans un ordre fixe.',
          },
          {
            q: 'Un fan paie alors que son hold vient d’expirer et que la place est repartie. Que fais-tu ?',
            a: 'La confirmation conditionnelle renvoie 0 ligne : on ne vend pas la place. On annule l’autorisation ou on rembourse, avec la même idempotency key pour ne pas le faire deux fois, et on lui propose une autre place. Pour rendre ce cas rare, le TTL couvre largement le temps de paiement, et on ne capture qu’après la confirmation.',
          },
          {
            q: 'Pourquoi ne pas simplement ajouter des serveurs d’API ?',
            a: 'Le pic arrive d’un coup, avant que de nouvelles machines aient démarré, et toutes les réservations finissent sur les mêmes lignes de la même base. La waiting room limite le débit à ce que la chaîne entière sait servir, et rend l’ordre d’entrée équitable.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : vendre une place une seule fois',
      badge: 'PRATIQUE',
      body: [
        'Tu lances 50 acheteurs sur la même place, d’abord avec « lire puis écrire », puis avec un `UPDATE` conditionnel. Tu poses ensuite un hold qui expire, et tu paies deux fois la même commande.',
      ],
      practice: {
        goal: 'Tu vois la race condition vendre la même place plusieurs fois, puis l’optimistic locking n’en vendre qu’une. Tu vois aussi un hold Redis refuser le second fan puis disparaître seul, et un paiement rejoué ne pas créer de second paiement.',
        needs: ['labo', 'k6'],
        minutes: 20,
        steps: [
          {
            text: 'Démarre le labo, puis remets toutes les places à `free`.',
            code: 'cd lab\ndocker compose up -d --build --wait\ncurl -s -X POST "localhost:8089/seats/reset"',
          },
          {
            text: 'La version naïve : 50 acheteurs visent la place 1 au même instant, et chaque requête fait un `SELECT` puis un `UPDATE` (route `?mode=naive`). Compte ensuite les réservations : `oversold` donne le nombre de ventes en trop.',
            code: 'docker compose run --rm -e MODE=naive k6 run /scripts/race.js\ncurl -s "localhost:8089/seats/stats"',
          },
          {
            text: `La version optimistic locking : une seule requête, \`UPDATE seats SET status = 'held' … WHERE id = 1 AND status = 'free'\` (route \`?mode=conditional\`). Remets les places à zéro et relance la même foule.`,
            code: 'curl -s -X POST "localhost:8089/seats/reset"\ndocker compose run --rm -e MODE=conditional k6 run /scripts/race.js\ncurl -s "localhost:8089/seats/stats"',
          },
          {
            text: 'Le hold dans Redis : Alice garde la place B-17 pendant 15 secondes, Bob essaie juste après. `TTL` donne le temps qui reste.',
            code: 'docker compose exec cache redis-cli SET hold:42:B-17 alice NX EX 15\ndocker compose exec cache redis-cli SET hold:42:B-17 bob NX EX 15\ndocker compose exec cache redis-cli TTL hold:42:B-17',
          },
          {
            text: 'Attends 15 secondes : Alice n’a pas payé. Bob retente sa chance.',
            code: 'docker compose exec cache redis-cli SET hold:42:B-17 bob NX EX 15\ndocker compose exec cache redis-cli GET hold:42:B-17',
          },
          {
            text: 'Le paiement : un double clic envoie deux fois la même commande, avec la même `Idempotency-Key`.',
            code: `for i in 1 2; do curl -s -X POST "localhost:8089/payments" -H "Idempotency-Key: commande-981" -H "Content-Type: application/json" -d '{"amount": 4500}'; echo; done`,
          },
        ],
        check: [
          'En mode `naive`, `oversold` est au-dessus de 0 : la même place est vendue plusieurs fois (entre 9 et 16 ventes en trop selon les essais sur la machine de test).',
          'En mode `conditional`, `/seats/stats` affiche `"holds":1` et `"oversold":0` ; k6 compte 49 requêtes en échec sur 50 (`http_req_failed` à 98 %) : ce sont les `409` « place déjà prise ».',
          'Le premier `SET … NX` répond `OK`, celui de Bob `(nil)`, et `TTL` donne 15 ou un peu moins. Après 15 secondes, le `SET` de Bob répond `OK` et `GET` renvoie `bob`.',
          'Les deux réponses de paiement ont le même `id` : la première avec `"replayed":false`, la seconde avec `"replayed":true`.',
        ],
        more: [
          `Dans \`docker compose exec db psql -U lab\`, confirme la vente comme à l’étape « Paiement » : \`UPDATE seats SET status = 'sold' WHERE id = 1 AND held_by = 'intrus';\`, puis avec le vrai \`held_by\`, lu par \`SELECT * FROM seats WHERE id = 1;\`.`,
          'Ouvre deux sessions `psql` et tape `BEGIN; SELECT * FROM seats WHERE id = 2 FOR UPDATE;` dans chacune : observe ce que fait la seconde jusqu’au `COMMIT;` de la première.',
        ],
      },
    },
  ],
}
