# Blueprint

**Comprendre pourquoi les systèmes cassent à grande échelle, puis construire ceux qui tiennent.**

Un cours interactif de *System Design*, en français. Chaque leçon s'appuie sur un schéma animé, propose un quiz et un défi où l'on construit soi-même le système, puis se termine par une fiche pour l'entretien.

![Accueil de Blueprint](docs/screens/accueil.png)

![Une étape de leçon](docs/screens/lecon.png)

![Un défi « Construis-le » réussi](docs/screens/bac-a-sable.png)

![Un quiz](docs/screens/quiz.png)

![Une fiche entretien](docs/screens/fiche.png)

## Le parcours

60 leçons en 10 parties : fondamentaux, scaling, databases, async et fiabilité, architecture et sécurité, data et médias, production et multi-region, problèmes classiques (recherche, proximité, compteurs, paiements), object-oriented design, et des études de cas pour finir.

Chaque leçon se termine par un exercice « Mettre en pratique » à faire sur ta machine, dans un labo Docker : une API derrière un load balancer, PostgreSQL, Redis, et k6, Prometheus, Toxiproxy, RabbitMQ ou Redpanda à la demande. Le guide est dans l'application (Guide du labo) et dans [lab/README.md](lab/README.md).

Les faits et les chiffres du cours viennent de documentations officielles et d'articles de référence, listés dans [SOURCES.md](SOURCES.md).

## Lancer en local

Il faut Node.js 22.12 ou plus récent.

```bash
npm install
```

```bash
npm run dev
```
