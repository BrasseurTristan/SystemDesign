# Blueprint

Un cours interactif de **System Design**, en français. Chaque leçon avance étape par étape sur un schéma isométrique animé : on voit les requêtes circuler, les serveurs saturer, les pannes se propager. Elle se termine par un exercice où l'on construit soi-même le système.

## Le parcours

39 leçons réparties en 13 chapitres :

| Chapitre | Leçons |
|---|---|
| Fondamentaux | Le trajet d'une requête · Estimations au dos de l'enveloppe · Concevoir une API |
| Passer à l'échelle | Répartition de charge · Le CDN · L'autoscaling |
| Données | Le cache · La réplication · Le sharding |
| Stockage & cohérence | SQL ou NoSQL ? · Les index · Cohérence & théorème CAP |
| Asynchrone & fiabilité | Les files de messages · La limitation de débit · Timeouts & disjoncteurs |
| Systèmes distribués | Le hachage cohérent · Consensus et élection de meneur · Transactions distribuées et sagas |
| Architecture | Monolithe ou microservices · Passerelle d'API et découverte de services · CQRS et event sourcing |
| Données spécialisées | La recherche plein texte · La recherche de proximité · Compteurs et classements |
| Sécurité | Sessions et jetons · OAuth 2.0 et connexion unique · Secrets et chiffrement |
| Fichiers & médias | Le stockage objet · Traiter les médias · Diffuser de la vidéo |
| Traitement de données | Le journal d'événements · Le traitement par lots · Le traitement de flux |
| En production | Observabilité : logs, métriques, traces · Déployer sans casser · SLI, SLO et budget d'erreur |
| Études de cas | Concevoir un raccourcisseur d'URL · Concevoir un fil d'actualité · Concevoir une messagerie |

Chaque leçon contient :

- **Des étapes animées** : une explication courte à côté du schéma, avec des paquets qui circulent et des compteurs (latence, débit, erreurs).
- **Un quiz** dont la réponse est expliquée.
- **« Construis-le »** : un bac à sable avec une situation, un objectif chiffré et des réglages à choisir. La simulation rejoue le scénario et dit si le système tient, et sinon pourquoi.
- **Une fiche entretien** : l'essentiel à retenir et deux questions types avec leur réponse.

La progression est enregistrée dans le navigateur (`localStorage`). On navigue avec les flèches ← → du clavier.

## Sources

Les faits et les chiffres du cours sont vérifiés contre des documentations officielles, des RFC et des articles de référence : voir [SOURCES.md](SOURCES.md).

## Démarrer

Il faut Node.js 22.12 ou plus récent, en version paire (22, 24…) : c'est ce qu'exigent Vite 8 et Vitest 5.

```bash
npm install
```

```bash
npm run dev
```

| Commande | Rôle |
|---|---|
| `npm run dev` | serveur de développement Vite |
| `npm test` | tests des simulations (Vitest) |
| `npm run build` | vérification TypeScript puis build de production dans `dist/` |
| `npm run preview` | sert le build de production |

## Stack

Vite, React 18, TypeScript, Tailwind CSS v4, Framer Motion pour les animations, Zustand pour la progression, React Router (routes en `#/lecon/<id>/<étape>`), et des icônes Lucide.

## Organisation du code

```
src/
  app/        accueil et routes
  iso/        moteur de rendu isométrique en SVG : nœuds, liens, étiquettes, paquets
  lesson/     lecteur de leçon : étapes, compteurs, menu
  exercises/  quiz, fiche entretien, bac à sable « Construis-le »
  content/    les leçons, écrites en données TypeScript
    sims/     une simulation par bac à sable, avec ses tests
  store/      progression
```

## Ajouter une leçon

Une leçon est un fichier de données dans `src/content/`, sans JSX. Il décrit la scène (nœuds, liens, étiquettes) puis une liste d'étapes. Chaque étape indique les éléments visibles, leurs états, les paquets à animer, les compteurs et le texte. Le type complet est dans `src/lesson/types.ts`.

Pour le bac à sable, on ajoute une simulation dans `src/content/sims/`. C'est une fonction pure et déterministe qui reçoit les réglages choisis et renvoie les images de l'animation, les vérifications et une explication. Les tests vérifient qu'**une seule** combinaison de réglages réussit, et que chaque autre échoue pour une raison qu'on peut expliquer.

On branche ensuite la leçon dans `src/content/index.ts`, dans la liste `lessons` et dans son chapitre.

## Style

Interface sobre et monochrome. La couleur ne sert qu'à signaler un état : vert si ça va, orange en tension, rouge en panne. Tout le contenu est en français.
