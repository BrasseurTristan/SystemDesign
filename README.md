# Blueprint

**Comprendre pourquoi les systèmes cassent à grande échelle, puis construire ceux qui tiennent.**

Blueprint est un cours interactif de *System Design*, entièrement en français. Il n'y a pas de pavés de théorie : chaque notion se découvre sur un schéma animé où l'on voit les requêtes circuler, les serveurs saturer et les pannes se propager. On termine chaque leçon en construisant soi-même le système.

![Accueil de Blueprint](docs/screens/accueil.png)

---

## Apprendre en regardant le système vivre

Chaque leçon avance pas à pas. À gauche du schéma, une explication courte. Sur le schéma, des paquets qui se déplacent, des serveurs qui chauffent, des étiquettes qui montrent ce qui se passe.

![Une étape de la leçon sur la répartition de charge](docs/screens/lecon.png)

Des compteurs suivent les chiffres qui comptent (latence, débit, taux d'erreur, charge), si bien qu'on *voit* où passe le temps.

![Les compteurs de la leçon « Le trajet d'une requête »](docs/screens/lecon-compteurs.png)

## Vérifier qu'on a compris

Chaque leçon contient un quiz de conception. La réponse est toujours expliquée, qu'elle soit juste ou fausse.

![Un quiz sur le streaming adaptatif](docs/screens/quiz.png)

## Construis-le

C'est le cœur du cours. On reçoit une situation (un pic de trafic, une panne, un redéploiement…), un objectif chiffré et des réglages à choisir. La simulation rejoue le scénario et dit si le système tient. S'il ne tient pas, elle explique pourquoi et aide à trouver la piste.

![Le bac à sable de la leçon sur la vidéo, réussi](docs/screens/bac-a-sable.png)

## Une fiche pour l'entretien

Chaque leçon se termine sur une fiche qui résume l'essentiel à retenir. Elle propose aussi des questions d'entretien types avec leur réponse, et on peut l'imprimer.

![La fiche entretien de la leçon sur la vidéo](docs/screens/fiche.png)

## De jour comme de nuit

L'interface est sobre et monochrome. La couleur ne sert qu'à signaler un état : vert si tout va bien, orange en tension, rouge en panne. Un mode sombre est inclus.

![Le mode sombre](docs/screens/sombre.png)

---

## Le parcours

42 leçons réparties en 14 chapitres, des bases jusqu'aux études de cas :

| | Chapitre | Leçons |
|---|---|---|
| 01 | Fondamentaux | Le trajet d'une requête · Estimations au dos de l'enveloppe · Concevoir une API |
| 02 | Passer à l'échelle | Répartition de charge · Le CDN · L'autoscaling |
| 03 | Données | Le cache · La réplication · Le sharding |
| 04 | Stockage & cohérence | SQL ou NoSQL ? · Les index · Cohérence & théorème CAP |
| 05 | Asynchrone & fiabilité | Les files de messages · La limitation de débit · Timeouts & disjoncteurs |
| 06 | Systèmes distribués | Le hachage cohérent · Consensus et élection de meneur · Transactions distribuées et sagas |
| 07 | Architecture | Monolithe ou microservices · Passerelle d'API et découverte de services · CQRS et event sourcing |
| 08 | Données spécialisées | La recherche plein texte · La recherche de proximité · Compteurs et classements |
| 09 | Sécurité | Sessions et jetons · OAuth 2.0 et connexion unique · Secrets et chiffrement |
| 10 | Fichiers & médias | Le stockage objet · Traiter les médias · Diffuser de la vidéo |
| 11 | Traitement de données | Le journal d'événements · Le traitement par lots · Le traitement de flux |
| 12 | En production | Observabilité : logs, métriques, traces · Déployer sans casser · SLI, SLO et budget d'erreur |
| 13 | Multi-région | Servir le monde entier · Des données sur plusieurs régions · Reprise après sinistre |
| 14 | Études de cas | Concevoir un raccourcisseur d'URL · Concevoir un fil d'actualité · Concevoir une messagerie |

La progression est enregistrée dans le navigateur, si bien qu'on reprend là où on s'était arrêté. On navigue au clavier avec les flèches ← →.

## Des informations sourcées

Les faits et les chiffres du cours sont vérifiés à partir de documentations officielles, de RFC et d'articles de référence. Les scénarios d'exercice, eux, sont des exemples et sont présentés comme tels. Toutes les références sont dans [SOURCES.md](SOURCES.md).

## Lancer en local

Il faut Node.js 22.12 ou plus récent.

```bash
npm install
```

```bash
npm run dev
```
