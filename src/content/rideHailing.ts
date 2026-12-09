import { Car, Database, Laptop, MemoryStick, Radio, Route } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { rideSim } from './sims/rideSim'

const base = ['drivers', 'riders', 'gw', 'e-drivers', 'e-riders', 'l-drivers', 'l-riders']
const withLoc = [...base, 'loc', 'e-gw-loc']
const withMatch = [...withLoc, 'match', 'e-gw-match', 'e-match-loc']
const full = [...withMatch, 'trips', 'e-match-trips']
const sharded = [...full, 'loc2', 'e-loc-loc2']

const position = (delay: number, kind: PacketSpec['kind'] = 'hs'): PacketSpec => ({ path: ['drivers', 'gw', 'loc'], kind, delay, dur: 1.2 })
const request = (delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({
  path: ['riders', 'gw', 'match', 'loc', 'match', 'gw', 'riders'],
  kind,
  returnKind: kind === 'req' ? 'res' : kind,
  delay,
  dur: 2.6,
})
const offer = (delay: number, kind: PacketSpec['kind'] = 'res'): PacketSpec => ({ path: ['match', 'gw', 'drivers'], kind, delay, dur: 1.2 })

export const rideHailing: Lesson = {
  id: 'ride-hailing',
  chapter: 'Études de cas',
  chapterIndex: 9,
  title: 'Concevoir une application de VTC',
  summary: 'Relier un passager au chauffeur disponible le plus proche, en temps réel, sans jamais promettre le même chauffeur à deux personnes.',
  minutes: 18,
  level: 'Avancé',
  scene: {
    nodes: [
      { id: 'drivers', shape: 'laptop', at: [-10, -4], title: 'Chauffeurs' },
      { id: 'riders', shape: 'laptop', at: [-10, 5], title: 'Passagers' },
      { id: 'gw', shape: 'block', at: [-4, 0], icon: Radio, title: 'Gateway (passerelle)', subtitle: 'WebSocket' },
      { id: 'loc', shape: 'block', at: [3, -5], icon: MemoryStick, title: 'Location service (positions)', subtitle: 'Redis GEO' },
      { id: 'loc2', shape: 'block', at: [9, -5], icon: MemoryStick, title: 'Shard 2', subtitle: 'zone voisine', size: 1, height: 1 },
      { id: 'match', shape: 'block', at: [3, 3], icon: Route, title: 'Matching', subtitle: 'offres' },
      { id: 'trips', shape: 'cylinder', at: [9, 3], icon: Database, title: 'Trips DB (courses)', subtitle: 'state machine' },
    ],
    edges: [
      { id: 'e-drivers', from: 'drivers', to: 'gw', arrow: 'both' },
      { id: 'e-riders', from: 'riders', to: 'gw', arrow: 'both' },
      { id: 'e-gw-loc', from: 'gw', to: 'loc', via: [[-1, 0], [-1, -5]], arrow: 'end' },
      { id: 'e-gw-match', from: 'gw', to: 'match', via: [[-1, 0], [-1, 3]], arrow: 'both' },
      { id: 'e-match-loc', from: 'match', to: 'loc', arrow: 'both' },
      { id: 'e-match-trips', from: 'match', to: 'trips', arrow: 'both' },
      { id: 'e-loc-loc2', from: 'loc', to: 'loc2', style: 'dashed', arrow: 'both' },
    ],
    labels: [
      { id: 'l-drivers', node: 'drivers', text: '1 position / 4 s', icon: Car, dy: 80 },
      { id: 'l-riders', node: 'riders', text: 'demandes de course', icon: Laptop, dy: 80 },
    ],
  },
  objectives: [
    { text: 'Cadrer : requirements et estimations', atStep: 3 },
    { text: 'Garder les positions en mémoire, dans un geo index', atStep: 5 },
    { text: 'Ne jamais attribuer un chauffeur à deux passagers', atStep: 7 },
    { text: 'Suivre la course, découper par zone, survivre aux pics', atStep: 10 },
  ],
  steps: [
    {
      short: 'Exigences',
      title: 'D’abord, poser les requirements',
      badge: 'CONCEPT',
      body: [
        '« Conçois une application de VTC comme Uber ou Lyft. » En anglais, on parle de **ride-hailing**. On commence par clarifier ce qu’elle doit faire.',
        '**Functional requirements** (exigences fonctionnelles) : le chauffeur se connecte et envoie sa position ; le passager voit les voitures autour de lui et demande une course ; le système trouve un chauffeur proche et disponible, qui accepte ou refuse ; les deux suivent la course en direct jusqu’à l’arrivée.',
        '**Non-functional requirements** (exigences non fonctionnelles) : un **matching** (attribution) en quelques secondes ; des positions fraîches ; **jamais** un chauffeur pour deux passagers ; tenir les pics (sortie de concert, pluie, gare un vendredi soir). Le paiement réutilise ce qu’on a vu dans la leçon « Débiter une seule fois ».',
      ],
      show: base,
      packets: [{ path: ['drivers', 'gw'], kind: 'hs', delay: 0, dur: 0.8 }, { path: ['riders', 'gw', 'riders'], kind: 'req', returnKind: 'res', delay: 0.6, dur: 1.4 }],
    },
    {
      short: 'Estimations',
      title: 'Les ordres de grandeur',
      badge: 'CONCEPT',
      body: [
        'Hypothèses de l’exercice : **500 000 chauffeurs** connectés au pic, qui envoient leur position toutes les **4 secondes**. C’est l’intervalle par défaut des positions envoyées pendant une course par l’API Guest Rides d’Uber. Cela fait 500 000 ÷ 4 = **125 000 écritures/s**.',
        'Côté passagers, on suppose **1 million de courses par jour** : ≈ 12 demandes/s en moyenne, peut-être 10 fois plus au pic. Le système est donc dominé par les **écritures de position**, pas par les courses.',
        'Une position, c’est un identifiant, une latitude, une longitude et une heure : une centaine d’octets. 500 000 × 100 octets ≈ **50 Mo**. Tout tient largement en mémoire.',
      ],
      show: withLoc,
      states: { loc: { badge: '125 000 écritures/s', status: 'warn' } },
      packets: [position(0), position(0.3), position(0.6), position(0.9), request(1.2)],
      metrics: [
        { label: 'Positions', value: 125000, unit: '/s' },
        { label: 'Demandes (moy.)', value: 12, unit: '/s' },
        { label: 'Positions en mémoire', value: 50, unit: 'Mo' },
      ],
    },
    {
      short: 'API',
      title: 'L’API et les données',
      badge: 'CONCEPT',
      body: [
        'Le passager crée une course avec `POST /rides` (départ, arrivée) et reçoit un identifiant. Le chauffeur répond à une offre avec `POST /offers/{id}/accept`. Les positions et les changements d’état, eux, passent par une connexion ouverte en permanence (on y vient).',
        'Deux sortes de données, deux stockages. La **course** est précieuse (elle se paie, elle se conteste) : elle va dans une base durable, avec son statut, le passager, le chauffeur et les horaires. La **position** d’un chauffeur a quelques secondes de vie : la perdre n’est pas grave, il en renverra une autre.',
      ],
      show: full,
      labels: [
        { id: 'l-post', node: 'match', text: 'POST /rides → 201 { id: "course-981" }', tone: 'code', dy: 95 },
        { id: 'l-pos', node: 'loc', text: 'chauffeur-42 → (2,35 ; 48,85) · il y a 3 s', tone: 'code', dy: -110 },
      ],
      packets: [request(0), { path: ['match', 'trips'], kind: 'hs', delay: 1.4, dur: 0.8 }, position(0.4)],
    },
    {
      short: 'Positions',
      title: 'Les positions vivent en mémoire',
      badge: 'PROBLÈME',
      body: [
        'Première idée : une table SQL `drivers(id, lat, lng, updated_at)` et un `UPDATE` à chaque position. À 125 000 écritures/s, chaque `UPDATE` passe par le journal de la base et met à jour ses index : on paie la durabilité pour une donnée périmée 4 secondes plus tard. Et deux index séparés sur la latitude et la longitude ne savent pas répondre à « autour de moi » (voir la leçon sur la **proximity search**).',
        'On garde les positions dans un magasin **en mémoire** avec un **geo index** (index géographique). Avec Redis, `GEOADD` range chaque chauffeur dans un **sorted set** (ensemble trié) : latitude et longitude sont entrelacées en un **geohash** (géohachage) de 52 bits qui sert de score. Ajouter ou déplacer un chauffeur coûte O(log N).',
        '`GEOSEARCH` (depuis Redis 6.2) cherche autour d’un point, dans un cercle (`BYRADIUS`) ou un rectangle (`BYBOX`), et trie du plus proche au plus loin (`ASC`). Redis examine les 9 zones (1 + 8 voisines) qui couvrent la forme, puis écarte ce qui en dépasse. Seules les courses vont en base.',
      ],
      show: withMatch,
      labels: [{ id: 'l-geo', node: 'loc', text: 'GEOSEARCH chauffeurs FROMLONLAT 2.35 48.85 BYRADIUS 2 km ASC COUNT 10 WITHDIST', tone: 'code', dx: 0, dy: -110 }],
      states: { loc: { badge: 'en mémoire', status: 'ok' } },
      packets: [position(0), position(0.4), request(0.8), position(1.2)],
    },
    {
      short: 'H3',
      title: 'Des hexagones pour découper la ville : H3',
      badge: 'CONCEPT',
      body: [
        'Uber a créé et publié en open source **H3**, une grille de cellules hexagonales qui couvre la Terre. Son blog d’ingénierie explique qu’elle sert à optimiser les prix et le **dispatch** (la répartition des courses), et à calculer le **surge pricing** (tarification dynamique) en mesurant l’offre et la demande dans chaque hexagone.',
        'Pourquoi des hexagones ? Un hexagone a **6 voisins**, tous à la même distance de son centre ; un carré en a 8, à deux distances différentes. Les anneaux de voisins (`gridDisk` dans la bibliothèque, « les cellules à au plus k pas ») ressemblent à des cercles : pratique pour « les chauffeurs à moins de 2 anneaux ».',
        'H3 a **16 résolutions** (0 à 15) ; chaque hexagone a **7 enfants**, d’environ un septième de sa surface. En résolution 8, un hexagone fait en moyenne **0,74 km²** ; en résolution 9, **0,11 km²**. Comme une sphère ne se pave pas qu’avec des hexagones, la grille contient aussi **12 pentagones**, placés en mer.',
      ],
      show: withMatch,
      states: { loc: { badge: 'cellule H3 rés. 8', status: 'ok' } },
      labels: [{ id: 'l-h3', node: 'loc', text: 'gridDisk(cellule, 1) → 7 cellules', tone: 'code', dx: 0, dy: -110 }],
      packets: [request(0), request(1.3)],
    },
    {
      short: 'Concurrence',
      title: 'Deux passagers, un seul chauffeur',
      badge: 'PROBLÈME',
      body: [
        'Deux passagers à 100 m l’un de l’autre demandent une course à la même seconde. Deux instances du service de matching cherchent autour d’eux, et trouvent le même chauffeur le plus proche.',
        'Chacune **lit** « disponible », puis **écrit** « pris ». Entre la lecture de l’une et l’écriture de l’autre, rien ne les empêche de conclure toutes les deux : c’est une **race condition** (accès concurrent). Le chauffeur reçoit deux passagers ; l’un des deux attendra pour rien.',
        'Ajouter un serveur ne règle rien, au contraire : plus il y a d’instances, plus les collisions sont probables dans une zone dense.',
      ],
      show: withMatch,
      states: { match: { badge: '2 × « disponible ! »', status: 'hot' } },
      packets: [request(0), request(0.15), offer(1.6, 'err'), offer(1.75, 'err')],
    },
    {
      short: 'Offre exclusive',
      title: 'Réserver de façon atomique, avec expiration',
      badge: 'CONCEPT',
      body: [
        'Il faut que « vérifier » et « réserver » soient **une seule opération atomique**. Avec Redis : `SET chauffeur:42 course-981 NX EX 15`. L’option `NX` n’écrit la clé que si elle n’existe pas encore : une seule des deux instances reçoit `OK`, l’autre passe au chauffeur suivant.',
        'L’option `EX 15` donne une **expiration** à la réservation : si le chauffeur ne répond pas (téléphone dans la poche), la clé disparaît après 15 secondes et l’offre part au suivant. Sans expiration, un chauffeur muet resterait réservé pour toujours. La documentation Redis recommande de mettre une valeur aléatoire dans la clé et de ne la supprimer que si elle correspond, et conseille l’algorithme **Redlock** pour un **lock** (verrou) plus robuste.',
        'Quand le chauffeur accepte, on écrit la course en base par une mise à jour **conditionnelle** (« passe à `accepted` seulement si le statut est encore `processing` ») : même idée, garantie par la base durable.',
      ],
      show: full,
      labels: [{ id: 'l-nx', node: 'match', text: 'SET chauffeur:42 course-981 NX EX 15 → OK / nil', tone: 'code', dy: 95 }],
      states: { match: { badge: '1 offre à la fois', status: 'ok' } },
      packets: [request(0), offer(1.5), { path: ['match', 'trips'], kind: 'hs', delay: 2.4, dur: 0.8 }],
    },
    {
      short: 'WebSockets',
      title: 'Suivre la voiture en direct',
      badge: 'CONCEPT',
      body: [
        'Le passager veut voir la voiture approcher ; le chauffeur doit recevoir l’offre tout de suite. Le **polling** (interrogation régulière), qui redemande au serveur toutes les secondes, gaspille des requêtes. Une **WebSocket** ouvre une session **bidirectionnelle** entre l’application et le serveur : chacun envoie quand il veut, sans redemander (RFC 6455).',
        'Une **gateway** (passerelle) tient ces connexions ouvertes. Les positions du chauffeur montent par sa connexion ; celles de la voiture attribuée redescendent vers le passager. Comme pour le chat, il faut savoir sur quelle gateway est connecté chaque utilisateur pour lui pousser un message.',
        'Pour les intégrations entre entreprises, Uber envoie aussi la position du chauffeur par **webhook**, toutes les 4 secondes par défaut pendant la course, dans son API Guest Rides.',
      ],
      show: full,
      packets: [position(0), { path: ['gw', 'riders'], kind: 'res', delay: 1.1, dur: 0.8 }, position(1.3), { path: ['gw', 'riders'], kind: 'res', delay: 2.4, dur: 0.8 }],
    },
    {
      short: 'Zones',
      title: 'Sharding par zone, et les zones chaudes',
      badge: 'CONCEPT',
      body: [
        '125 000 écritures/s et toutes les recherches sur un seul nœud, c’est trop. On fait du **sharding** par zone géographique : une recherche ne regarde que les chauffeurs autour du passager, donc presque toujours un seul shard. H3 s’y prête : des lieux proches ont en général des index numériquement proches. Au bord d’une zone, on interroge aussi le shard voisin.',
        'Mais la charge suit la foule, pas la carte : une sortie de concert, un aéroport ou une gare créent un **hot spot** (zone chaude). Un shard par ville concentre tout ce pic sur un seul nœud. On découpe donc en **blocs de cellules** répartis selon la charge, et on redécoupe une zone trop demandée en cellules plus fines.',
        'Et si un shard tombe ? Les positions sont perdues… pendant 4 secondes : les chauffeurs les renvoient d’eux-mêmes. Les réservations expirent seules. Ce qui doit survivre, c’est la base des courses, avec ses **replicas** (réplicas) habituels.',
      ],
      show: sharded,
      states: { loc: { badge: 'Saint-Denis · 140 %', status: 'hot' }, loc2: { badge: 'voisine · 20 %', status: 'ok' } },
      packets: [position(0, 'err'), position(0.3, 'err'), request(0.6), { path: ['loc', 'loc2'], kind: 'hs', delay: 1.5, dur: 0.8 }],
    },
    {
      short: 'États',
      title: 'Une course est une state machine',
      badge: 'À RETENIR',
      body: [
        'Une course passe par des états précis, et chaque transition n’est permise qu’à partir de certains états : c’est une **state machine** (machine à états). L’API Ride Requests d’Uber en documente huit : `processing` (on cherche un chauffeur), `no_drivers_available`, `accepted`, `arriving`, `in_progress`, `completed`, `driver_canceled`, `rider_canceled`.',
        'Chaque transition est une mise à jour conditionnelle en base : une annulation qui arrive après `completed` est refusée, un chauffeur ne peut pas démarrer une course déjà annulée. Chaque changement d’état est aussi poussé aux deux applications par la WebSocket.',
        'C’est cet historique durable qui sert à facturer, à rembourser et à répondre à une réclamation, bien après que les positions ont disparu de la mémoire.',
      ],
      show: full,
      labels: [{ id: 'l-states', node: 'trips', text: 'processing → accepted → arriving → in_progress → completed', tone: 'code', dy: 95 }],
      packets: [{ path: ['match', 'trips'], kind: 'hs', delay: 0, dur: 0.8 }, { path: ['match', 'gw', 'riders'], kind: 'res', delay: 0.9, dur: 1.2 }, offer(1)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['La question piège de cet entretien.'],
      show: full,
      quiz: {
        question: 'Deux instances du matching visent le même chauffeur au même instant. Qu’est-ce qui garantit qu’il n’aura qu’un passager ?',
        choices: [
          'Lire son statut juste avant de l’écrire',
          'Une réservation atomique « seulement si absente », avec une expiration',
          'Rafraîchir les positions toutes les secondes au lieu de 4',
          'Mettre plus d’instances de matching',
        ],
        answer: 1,
        explanation:
          'Entre une lecture et une écriture séparées, l’autre instance peut passer : c’est une race condition. Une opération atomique comme SET … NX ne réussit que pour une seule instance. L’expiration libère le chauffeur s’il ne répond pas.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le matching d’une app de VTC',
      badge: 'EXERCICE',
      body: [],
      sandbox: rideSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Le déroulé type, en 45 minutes.'],
      cheatsheet: {
        title: 'Application de VTC (ride-hailing)',
        sections: [
          {
            heading: 'Cadrage',
            items: [
              'Dans l’exercice : 500 000 chauffeurs, 1 position / 4 s → **125 000 écritures/s**.',
              'Les positions dominent ; ~50 Mo en mémoire.',
              '`POST /rides`, offres et positions par **WebSocket**.',
            ],
          },
          {
            heading: 'Positions',
            items: [
              'En mémoire, pas en base SQL : elles vivent 4 s.',
              '**Geo index** (index géographique) : Redis `GEOADD` / `GEOSEARCH`, geohash 52 bits.',
              '**H3** (Uber) : hexagones, 6 voisins équidistants, 16 résolutions.',
            ],
          },
          {
            heading: 'Matching (attribution)',
            items: [
              'Lire puis écrire = **race condition** (accès concurrent).',
              'Réservation atomique : `SET chauffeur NX EX 15`.',
              'L’expiration fait passer l’offre au chauffeur suivant.',
            ],
          },
          {
            heading: 'Échelle et états',
            items: [
              '**Sharding** par blocs de cellules, selon la charge.',
              '**Hot spot** (zone chaude) : redécouper plus fin.',
              '**State machine** (machine à états) : `processing` → `accepted` → `arriving` → `in_progress` → `completed`.',
            ],
          },
        ],
        questions: [
          {
            q: 'Que se passe-t-il si le shard des positions d’une zone tombe ?',
            a: 'Les positions sont perdues, mais elles n’ont que quelques secondes de vie : les chauffeurs les renvoient au prochain intervalle, et un réplica ou un nouveau nœud se remplit tout seul. Les réservations en cours expirent. Les courses, elles, sont dans une base durable répliquée : rien d’important n’est perdu.',
          },
          {
            q: 'Comment gères-tu la sortie d’un stade, avec des milliers de demandes dans la même cellule ?',
            a: 'Le sharding se fait par blocs de cellules H3 rééquilibrés selon la charge, et une cellule chaude peut être découpée en cellules plus fines (une résolution de plus = 7 enfants). Je limite aussi le nombre de chauffeurs examinés (GEOSEARCH … COUNT), et je propose les offres une par une, chacune avec une expiration.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : trouver un chauffeur et le réserver',
      badge: 'PRATIQUE',
      body: [
        'Tu ranges des chauffeurs dans un geo index Redis, tu cherches les plus proches, tu en réserves un de façon atomique avec une expiration, puis tu fais avancer une course comme une state machine dans PostgreSQL.',
      ],
      practice: {
        goal: 'Tu vois `GEOSEARCH` trier les chauffeurs par distance, `SET … NX` n’accepter qu’une offre sur deux, la réservation disparaître seule après 15 secondes, et une transition interdite ne modifier aucune ligne.',
        needs: ['labo'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: 'Cinq chauffeurs envoient leur position dans Paris (longitude, puis latitude). Un passager demande une course près de (2,35 ; 48,85) : cherche les chauffeurs à moins de 2 km, du plus proche au plus loin. `TYPE` montre comment Redis range ce geo index.',
            code: 'docker compose exec cache redis-cli GEOADD chauffeurs 2.3522 48.8566 c1 2.3601 48.8530 c2 2.3376 48.8606 c3 2.2945 48.8584 c4 2.3700 48.8900 c5\ndocker compose exec cache redis-cli GEOSEARCH chauffeurs FROMLONLAT 2.35 48.85 BYRADIUS 2 km ASC COUNT 10 WITHDIST\ndocker compose exec cache redis-cli TYPE chauffeurs',
          },
          {
            text: 'Deux instances du matching visent toutes les deux `c1`, le plus proche, pour deux courses différentes. Chacune tente la réservation atomique.',
            code: 'docker compose exec cache redis-cli SET chauffeur:c1 course-981 NX EX 15\ndocker compose exec cache redis-cli SET chauffeur:c1 course-982 NX EX 15\ndocker compose exec cache redis-cli TTL chauffeur:c1',
          },
          {
            text: 'Le chauffeur ne répond pas. Attends 15 secondes, puis regarde la réservation : l’offre peut partir au chauffeur suivant.',
            code: 'docker compose exec cache redis-cli GET chauffeur:c1',
          },
          {
            text: "La course, elle, va en base. Ouvre `psql`, crée la table, puis tente trois transitions : `c1` accepte, `c2` accepte la même course, et quelqu’un veut la terminer alors qu’elle n’a pas démarré. Chaque transition est un `UPDATE` conditionnel sur le statut.",
            code: "docker compose exec db psql -U lab\nCREATE TABLE rides (id text PRIMARY KEY, status text NOT NULL, driver text);\nINSERT INTO rides VALUES ('course-981', 'processing', NULL);\nUPDATE rides SET status = 'accepted', driver = 'c1' WHERE id = 'course-981' AND status = 'processing';\nUPDATE rides SET status = 'accepted', driver = 'c2' WHERE id = 'course-981' AND status = 'processing';\nUPDATE rides SET status = 'completed' WHERE id = 'course-981' AND status = 'in_progress';\nSELECT * FROM rides;",
          },
          {
            text: 'Quitte `psql` (`\\q`). Dernière mesure : combien de positions un seul nœud Redis absorbe-t-il ? `redis-benchmark` (livré avec Redis) envoie 200 000 `GEOADD` avec 50 connexions, pour des chauffeurs tirés au hasard parmi 500 000. Lis la dernière ligne.',
            code: 'docker compose exec cache redis-benchmark -q -n 200000 -c 50 -r 500000 GEOADD positions 2.35 48.85 chauffeur:__rand_int__',
          },
        ],
        check: [
          '`GEOSEARCH` renvoie `c1` (environ 0,75 km), `c2` (0,81 km) et `c3` (1,49 km), dans cet ordre ; `c4` et `c5`, au-delà de 2 km, n’apparaissent pas. `TYPE` répond `zset` : un sorted set.',
          'Le premier `SET … NX` répond `OK`, le second `(nil)`, et `TTL` donne 15 ou un peu moins. Après 15 secondes, `GET chauffeur:c1` répond `(nil)`.',
          'Dans `psql` : `UPDATE 1` pour l’acceptation de `c1`, puis `UPDATE 0` deux fois ; la course reste `accepted`, avec `c1`.',
          'La dernière ligne de `redis-benchmark` donne plusieurs dizaines de milliers de requêtes par seconde (environ 67 000 sur la machine de test). Compare-la aux 125 000 écritures/s de l’estimation, sans marge pour les pics : c’est ce qui pousse au sharding par zone.',
        ],
        more: [
          'Déplace `c2` tout près du passager avec un nouveau `GEOADD` sur le même membre, puis relance la recherche : qui sort en premier ?',
          'Complète la state machine : écris les `UPDATE` de `accepted` à `arriving`, puis `in_progress` et `completed`, et vérifie qu’un `rider_canceled` est refusé après `completed`.',
        ],
      },
    },
  ],
}
