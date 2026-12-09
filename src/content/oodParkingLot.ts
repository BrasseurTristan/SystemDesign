import { Bus, Car, Layers, ListOrdered, Motorbike, RectangleHorizontal, Warehouse } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { IsoEdge, IsoNode, PacketSpec } from '../iso/types'
import { parkingSandbox } from './sims/parkingSim'

const nodes: IsoNode[] = [
  { id: 'size', shape: 'block', at: [-12, -5], icon: ListOrdered, title: 'VehicleSize (taille)', subtitle: 'Enum' },
  { id: 'vehicle', shape: 'block', at: [-4, -5], icon: Car, title: 'Vehicle (véhicule)', subtitle: 'abstraite' },
  { id: 'moto', shape: 'block', at: [-11, 3], icon: Motorbike, title: 'Motorcycle', subtitle: '1 place' },
  { id: 'car', shape: 'block', at: [-4, 3], icon: Car, title: 'Car', subtitle: '1 place' },
  { id: 'bus', shape: 'block', at: [3, 3], icon: Bus, title: 'Bus', subtitle: '5 places' },
  { id: 'spot', shape: 'block', at: [5, -5], icon: RectangleHorizontal, title: 'ParkingSpot (place)', subtitle: 'vehicle' },
  { id: 'level', shape: 'block', at: [12, -5], icon: Layers, title: 'Level (niveau)', subtitle: 'spots' },
  { id: 'lot', shape: 'block', at: [12, 3], icon: Warehouse, title: 'ParkingLot (parking)', subtitle: 'levels' },
]

const edges: IsoEdge[] = [
  { id: 'e-size', from: 'vehicle', to: 'size', arrow: 'end' },
  { id: 'e-moto', from: 'moto', to: 'vehicle', style: 'dashed', arrow: 'end' },
  { id: 'e-car', from: 'car', to: 'vehicle', style: 'dashed', arrow: 'end' },
  { id: 'e-bus', from: 'bus', to: 'vehicle', style: 'dashed', arrow: 'end' },
  { id: 'e-lot', from: 'lot', to: 'level', arrow: 'end' },
  { id: 'e-level', from: 'level', to: 'spot', arrow: 'end' },
  { id: 'e-spot', from: 'spot', to: 'vehicle', arrow: 'end' },
]

const vehicles = ['size', 'vehicle', 'e-size']
const withKinds = [...vehicles, 'moto', 'car', 'bus', 'e-moto', 'e-car', 'e-bus']
const all = [...withKinds, 'spot', 'level', 'lot', 'e-lot', 'e-level', 'e-spot']

const park = (delay: number): PacketSpec => ({ path: ['lot', 'level', 'spot', 'vehicle'], kind: 'req', delay, dur: 1.6 })
const fits = (delay: number): PacketSpec => ({ path: ['spot', 'vehicle', 'spot'], kind: 'hs', delay, dur: 0.9 })

export const oodParkingLot: Lesson = {
  id: 'ood-parking-lot',
  chapter: 'Object-oriented design',
  chapterIndex: 10,
  title: 'Concevoir un parking',
  summary: 'Motos, voitures et bus sur plusieurs niveaux : polymorphism (polymorphisme), composition et places consécutives.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: { nodes, edges, labels: [] },
  objectives: [
    { text: 'Poser les règles du parking avant les classes', atStep: 0 },
    { text: 'Laisser chaque véhicule dire où il tient', atStep: 2 },
    { text: 'Garer un bus sur plusieurs places', atStep: 5 },
    { text: 'Trouver une place sans gaspiller', atStep: 6 },
  ],
  steps: [
    {
      short: 'Besoins',
      title: 'Les règles du parking',
      badge: 'PROBLÈME',
      body: [
        'Comme dans le System Design Primer, on commence par les « constraints and assumptions ». Quels véhicules ? **Moto, voiture, bus**. Prennent-ils des places différentes ? Oui : une place moto accueille une moto ; une place **compacte** ou **large**, une moto ou une voiture.',
        'Un bus se gare s’il trouve **5 places larges consécutives**. Et le parking a **plusieurs niveaux**. Ces réponses dictent presque toutes les classes.',
      ],
      show: ['lot'],
      labels: [{ id: 'l-rules', node: 'lot', text: 'moto · voiture · bus = 5 larges', tone: 'note', dy: 90 }],
    },
    {
      short: 'Vehicle',
      title: 'Une Enum et une classe abstraite',
      badge: 'CONCEPT',
      body: [
        '`VehicleSize` est une **Enum** (énumération) : `MOTORCYCLE`, `COMPACT`, `LARGE`. Elle sert aux véhicules comme aux places.',
        '`Vehicle` est une **abstract class** (classe abstraite) : elle garde la plaque (`license_plate`), le nombre de places à prendre (`spot_size`) et la liste `spots_taken`. Elle sait `take_spot(spot)` et `clear_spots()`, mais laisse `can_fit_in_spot(spot)` abstraite. (Dans le code du Primer, `__init__` lit `self.spot_size` sans l’affecter : en entretien, on écrirait `self.spot_size = spot_size`.)',
      ],
      show: vehicles,
      focus: ['vehicle'],
      labels: [{ id: 'l-fit', node: 'vehicle', text: 'can_fit_in_spot(spot) → bool', tone: 'code', dy: -100 }],
    },
    {
      short: 'Sous-classes',
      title: 'Chaque véhicule sait où il tient',
      badge: 'CONCEPT',
      body: [
        '`Motorcycle`, `Car` et `Bus` héritent de `Vehicle` et redéfinissent `can_fit_in_spot()`. Chez le Primer : la moto tient partout (`return True`), la voiture dans une place compacte ou large, le bus seulement dans une place large, avec `spot_size=5`.',
        'C’est du **polymorphism** (polymorphisme) : le parking appelle `vehicle.can_fit_in_spot(spot)` sans savoir quel véhicule il a en face. Ajouter un camion, c’est une sous-classe de plus, pas un `if` de plus dans le parking.',
      ],
      show: withKinds,
      focus: ['moto', 'car', 'bus'],
      labels: [
        { id: 'l-car', node: 'car', text: 'COMPACT ou LARGE', tone: 'code', dy: 90 },
        { id: 'l-bus', node: 'bus', text: 'LARGE × 5', tone: 'code', dy: 90 },
      ],
    },
    {
      short: 'Composition',
      title: 'ParkingLot → Level → ParkingSpot',
      badge: 'CONCEPT',
      body: [
        'Côté bâtiment, c’est de la **composition** : un `ParkingLot` a des `levels`, un `Level` a des `spots`, une `ParkingSpot` a (au plus) un `vehicle`. Chaque place connaît son niveau, sa rangée (`row`) et son numéro (`spot_number`).',
        '`ParkingLot.park_vehicle(vehicle)` essaie chaque niveau dans l’ordre et s’arrête au premier qui accepte. Le parking ne cherche pas lui-même une place : il **délègue** au niveau, qui connaît ses places.',
      ],
      show: all,
      focus: ['lot', 'level', 'spot'],
      labels: [{ id: 'l-park', node: 'lot', text: 'park_vehicle(v) → bool', tone: 'code', dy: 90 }],
      packets: [park(0), park(2)],
    },
    {
      short: 'ParkingSpot',
      title: 'La place demande au véhicule',
      badge: 'CONCEPT',
      body: [
        '`ParkingSpot.can_fit_vehicle(vehicle)` vérifie d’abord qu’elle est libre (`self.vehicle is None`), puis renvoie `vehicle.can_fit_in_spot(self)`.',
        'Chacun garde sa responsabilité : la place sait si elle est occupée, le véhicule sait quelle taille lui convient. Aucune classe ne fouille dans les attributs de l’autre pour décider à sa place.',
      ],
      show: all,
      focus: ['spot', 'vehicle'],
      labels: [{ id: 'l-spot', node: 'spot', text: 'can_fit_vehicle(v)', tone: 'code', dy: -100 }],
      packets: [fits(0), fits(1.4)],
    },
    {
      short: 'Bus',
      title: 'Le bus et ses 5 places à la suite',
      badge: 'PROBLÈME',
      body: [
        'Un bus ne tient pas dans **une** place : il en faut 5 larges, **consécutives**. Le Primer le prévoit avec `Level._park_starting_at_spot(spot, vehicle)` : occuper les places à partir de `spot.spot_number`, sur `vehicle.spot_size` places, chacune ajoutée à `spots_taken`.',
        '`Level` définit `SPOTS_PER_ROW = 10`. On suppose qu’une suite de places ne passe pas d’une rangée à l’autre : on cherche 5 places larges libres **dans la même rangée**. Cinq places libres éparpillées ne font pas une place de bus.',
      ],
      show: all,
      focus: ['bus', 'level'],
      states: { bus: { badge: '5 × LARGE' } },
      labels: [{ id: 'l-start', node: 'level', text: '_park_starting_at_spot(spot, v)', tone: 'code', dy: -100 }],
      packets: [park(0)],
    },
    {
      short: 'Chercher',
      title: 'Trouver une place libre',
      badge: 'CONCEPT',
      body: [
        '`Level._find_available_spot(vehicle)` est laissée à écrire dans le Primer. Le plus simple : parcourir les places du niveau et renvoyer la première où `can_fit_vehicle()` répond oui (ou le début de 5 places larges libres pour un bus). C’est **O(n)** en nombre de places, et `Level.available_spots` permet de sauter un niveau plein.',
        'Mais « la première qui convient » gaspille : une voiture sur une place large, c’est une place de moins pour un bus. Mieux vaut donner à chacun **la plus petite place qui lui convient**. Si le parcours devient trop lent, on peut garder une liste de places libres par taille ; c’est un compromis mémoire contre temps, à discuter avec l’interviewer.',
      ],
      show: all,
      focus: ['level'],
      states: { car: { badge: 'COMPACT d’abord' } },
      packets: [fits(0), fits(1), fits(2)],
    },
    {
      short: 'Cas limites',
      title: 'Partir, et le parking plein',
      badge: 'À RETENIR',
      body: [
        'Au départ, `Vehicle.clear_spots()` appelle `remove_vehicle()` sur chaque place de `spots_taken`, puis vide la liste ; le niveau tient son compteur à jour avec `spot_freed()`. Oublier cette étape laisse des places « fantômes », occupées par des véhicules partis.',
        'Si aucun niveau n’accepte, `ParkingLot.park_vehicle()` renvoie `False` : le véhicule est refusé, sans exception. Dernier piège : un bus garé sur 5 places doit les rendre **toutes** les 5.',
      ],
      show: all,
      focus: ['vehicle', 'spot'],
      states: { spot: { badge: 'remove_vehicle()', status: 'ok' } },
      labels: [{ id: 'l-clear', node: 'vehicle', text: 'clear_spots()', tone: 'code', dy: -100 }],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une nouvelle sorte de véhicule.'],
      show: all,
      quiz: {
        question: 'On ajoute les camions, qui prennent 2 places larges. Que modifies-tu ?',
        choices: [
          'Un `if vehicle == "truck"` dans `ParkingLot.park_vehicle()`',
          'Une sous-classe `Truck(Vehicle)` avec `spot_size=2` et son `can_fit_in_spot()`',
          'Une nouvelle classe `TruckLevel` réservée aux camions',
          'Une valeur `TRUCK` dans `VehicleSize`, sans autre changement',
        ],
        answer: 1,
        explanation:
          'Le parking ne connaît que `Vehicle` : chaque sous-classe dit combien de places elle prend et où elle tient. Un camion est une sous-classe de plus ; la recherche de places consécutives, déjà écrite pour le bus, marche aussi pour 2 places.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le parking à deux niveaux',
      badge: 'EXERCICE',
      body: [],
      sandbox: parkingSandbox,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel pour concevoir un parking.'],
      cheatsheet: {
        title: 'Concevoir un parking',
        sections: [
          {
            heading: 'Classes',
            items: [
              '`VehicleSize` : Enum (énumération) MOTORCYCLE, COMPACT, LARGE.',
              '`Vehicle` : abstract class (classe abstraite), `can_fit_in_spot()` abstraite.',
              '`Motorcycle`, `Car`, `Bus` (`spot_size=5`).',
              '`ParkingLot` → `Level` → `ParkingSpot` : composition.',
            ],
          },
          {
            heading: 'Méthodes clés',
            items: [
              '`ParkingLot.park_vehicle(v)` : essaie chaque niveau.',
              '`ParkingSpot.can_fit_vehicle(v)` : libre, puis demande au véhicule.',
              '`Level._park_starting_at_spot()` : places consécutives.',
              '`Vehicle.clear_spots()` : rend chaque place au départ.',
            ],
          },
          {
            heading: 'Choix',
            items: ['Polymorphism (polymorphisme) plutôt que des `if` sur le type.', 'La plus petite place qui convient.', 'Bus : 5 larges consécutives, même rangée.', 'Recherche O(n), ou listes de places libres par taille.'],
          },
          {
            heading: 'Questions à poser',
            items: ['Quels véhicules, quelles tailles de places ?', 'Combien de places pour un bus, consécutives ?', 'Plusieurs niveaux ?'],
          },
          {
            heading: 'Extensions',
            items: ['Tickets et paiement à la sortie.', 'Affichage des places libres par niveau.', 'Nouveaux véhicules : une sous-classe de Vehicle.'],
          },
        ],
        questions: [
          {
            q: 'Où mets-tu la règle « une voiture tient dans une place compacte ou large » ?',
            a: 'Dans `Car.can_fit_in_spot()`. Chaque véhicule connaît ses règles ; la place vérifie seulement qu’elle est libre puis lui demande. Ajouter un type de véhicule ne touche ni au parking ni aux niveaux.',
          },
          {
            q: 'Comment gares-tu un bus ?',
            a: 'Je cherche, dans une rangée, 5 places larges libres consécutives, puis je les occupe toutes à partir de la première et je les ajoute à `spots_taken`. Au départ, `clear_spots()` les rend toutes.',
          },
          {
            q: 'Comment éviter de gaspiller les places larges ?',
            a: 'Je donne à chaque véhicule la plus petite place qui lui convient : moto en place moto, voiture en compacte. Les places larges ne servent aux autres que s’il n’y a rien de plus petit.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : coder le parking',
      badge: 'PRATIQUE',
      body: ['Tu codes les véhicules, les places, les niveaux et le parking en Python, et des tests vérifient la plus petite place et les bus. Puis tu passes à « la première place qui convient » pour voir un bus refusé.'],
      practice: {
        goal: 'Tu vois les 13 tests passer, puis trois tests échouer quand une voiture prend la première place libre : le bus ne trouve plus ses 5 places larges.',
        needs: ['python3'],
        minutes: 35,
        steps: [
          { text: 'Va dans le dossier des exercices et lance les tests sur le squelette `parking_lot.py`. Seule l’Enum `VehicleSize` est écrite : les 13 tests sont en erreur.', code: 'cd lab/ood\npython3 -m unittest test_parking_lot -v' },
          { text: 'Ouvre `parking_lot.py`. Rends `Vehicle` abstraite (`@abstractmethod` sur `can_fit_in_spot`), écris son constructeur, `take_spot` et `clear_spots`. Puis `Motorcycle`, `Car` et `Bus` : chacun appelle `super().__init__` avec sa taille et son `spot_size`.', code: 'python3 -m unittest test_parking_lot -v' },
          { text: 'Écris `ParkingSpot` : `can_fit_vehicle` vérifie que la place est libre, puis demande au véhicule. `remove_vehicle` prévient le niveau avec `spot_freed()`.', code: 'python3 -m unittest test_parking_lot -v' },
          { text: 'Écris `Level` et `ParkingLot`. Dans `_find_available_spot`, une moto ou une voiture prend **la plus petite place** qui lui convient (compare `spot.size.value`) ; un bus cherche 5 places consécutives libres dans la même rangée (`row`). Relance jusqu’à `OK`.', code: 'python3 -m unittest test_parking_lot -v' },
          { text: 'Casse exprès : colle ces lignes au début de `_find_available_spot`. Un véhicule d’une place y prend la première place qui convient.', code: '        if vehicle.spot_size == 1:\n            for spot in self.spots:\n                if spot.can_fit_vehicle(vehicle):\n                    return spot\n            return None' },
          { text: 'Relance les tests, puis retire les lignes collées.', code: 'python3 -m unittest test_parking_lot -v' },
        ],
        check: [
          'Avec le squelette : `FAILED (errors=13)`.',
          'Avec ton parking : `Ran 13 tests in …` puis `OK`.',
          'Avec « la première place » : `FAILED (failures=3)`. Les deux tests de la plus petite place échouent, et `test_voiture_laisse_la_place_au_bus` affiche `la voiture a pris une place large` : le bus est refusé.',
        ],
        more: [
          'Ajoute un `Truck` (camion) qui prend 2 places larges. Combien de lignes changes-tu en dehors de la nouvelle classe ?',
          'Garde une liste de places libres par taille pour ne plus parcourir tout le niveau. Que faut-il mettre à jour quand un véhicule part ?',
        ],
      },
    },
  ],
}
