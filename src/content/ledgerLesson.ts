import { Laptop } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { ACCOUNTS, ledger, ledgerEdges, ledgerNodes } from './sims/ledgerSim'

const base = ['users', 'l-users', 'api', 'ledger', 'e-users', 'e-ledger']
const full = [...base, ...ACCOUNTS, ...ACCOUNTS.map((a) => `e-${a}`)]

const sale = (delay: number): PacketSpec => ({ path: ['users', 'api', 'ledger'], kind: 'req', delay, dur: 1.2 })
const post = (a: string, delay: number, kind: PacketSpec['kind'] = 'hs'): PacketSpec => ({ path: ['ledger', a], kind, delay, dur: 0.7 })
const sale3 = (d: number): PacketSpec[] => [sale(d), post('acc-client', d + 1.2), post('acc-seller', d + 1.25), post('acc-fees', d + 1.3)]

export const ledgerLesson: Lesson = {
  id: 'ledger',
  chapter: 'Problèmes classiques',
  chapterIndex: 8,
  title: 'Le ledger',
  summary: 'Compter l’argent en centimes, en double-entry bookkeeping (partie double), avec des écritures qu’on ne modifie jamais.',
  minutes: 11,
  level: 'Intermédiaire',
  scene: { nodes: ledgerNodes, edges: ledgerEdges, labels: [{ id: 'l-users', node: 'users', text: 'ventes', icon: Laptop, dy: 80 }] },
  objectives: [
    { text: 'Pourquoi jamais de flottants', atStep: 2 },
    { text: 'Le double-entry bookkeeping', atStep: 3 },
    { text: 'Des écritures immuables', atStep: 4 },
  ],
  steps: [
    {
      short: 'Un solde',
      title: 'Une colonne « solde »',
      badge: 'PROBLÈME',
      body: [
        'Première idée : une table `comptes` avec une colonne `solde`. Une vente ? `UPDATE comptes SET solde = solde + 10`.',
        'Ça marche… jusqu’au premier litige. Le client dit avoir été débité deux fois, le vendeur dit n’avoir rien reçu : la base ne garde que le **dernier chiffre**, pas ce qui l’a produit. Modern Treasury le résume : modifier des soldes directement crée un système **sujet aux erreurs**.',
      ],
      show: base,
      states: { ledger: { badge: 'solde = 1 234,50 €', status: 'warn' } },
      packets: [sale(0), sale(1), sale(2)],
    },
    {
      short: 'Centimes',
      title: 'Jamais de nombres à virgule',
      badge: 'À RETENIR',
      body: [
        'Un nombre flottant binaire ne sait pas représenter 0,1 exactement. La documentation de Python le montre : `0.1 + 0.1 + 0.1 == 0.3` vaut `False`. Additionne un million de fois 0,10 € et tu obtiens 100 000,0000013 €, jamais égal au relevé de la banque.',
        'On compte donc en **entiers, dans la plus petite unité de la devise**. C’est ce qu’attend l’API de Stripe : `1000` pour 10 USD. Mais cette unité varie : la norme ISO 4217 donne 2 décimales à l’euro, 0 au yen (`500` = 500 JPY), 3 au dinar koweïtien. Python propose aussi le module `decimal`, prévu pour la comptabilité.',
      ],
      show: base,
      labels: [{ id: 'l-cents', node: 'ledger', text: 'montant = 1000 (centimes)', tone: 'code', dy: -100 }],
      packets: [sale(0), sale(1)],
    },
    {
      short: 'Double-entry',
      title: 'Le double-entry bookkeeping',
      badge: 'CONCEPT',
      body: [
        'La comptabilité a une réponse : le **double-entry bookkeeping** (partie double). Chaque transaction a **au moins deux écritures**, et le total des débits égale celui des crédits : l’argent vient de quelque part et va quelque part.',
        'Une vente de 10 € : le compte client perd 1 000 centimes, le vendeur en gagne 970, la commission 30. La somme fait **zéro**. Chez Square, chaque transaction doit s’équilibrer à zéro : chaque centime perdu quelque part est gagné ailleurs.',
      ],
      show: full,
      states: { 'acc-client': { badge: '− 1 000' }, 'acc-seller': { badge: '+ 970' }, 'acc-fees': { badge: '+ 30' }, ledger: { badge: 'somme = 0', status: 'ok' } },
      packets: [...sale3(0), ...sale3(2)],
    },
    {
      short: 'Immuable',
      title: 'On ajoute, on ne modifie jamais',
      badge: 'CONCEPT',
      body: [
        'Les écritures sont **ajoutées, jamais modifiées ni effacées** : chez Square, il n’y a pas d’`UPDATE`, seulement des `INSERT`. Une erreur ? On passe une **nouvelle écriture qui corrige** la précédente, et il reste toujours une trace de ce qui s’est passé.',
        'Le **solde** n’est plus une donnée qu’on écrase : c’est la somme des écritures du compte. On peut le garder à côté pour le lire vite, mais il se déduit toujours des écritures.',
      ],
      show: full,
      labels: [{ id: 'l-fix', node: 'acc-seller', text: 'correction : − 970, puis + 950', tone: 'code', dx: 0, dy: -95 }],
      packets: [...sale3(0), post('acc-seller', 2, 'err'), post('acc-seller', 2.6)],
    },
    {
      short: 'Pourquoi',
      title: 'Ce que ça rapporte',
      badge: 'ASTUCE',
      body: [
        'Square note que le double-entry bookkeeping oblige à dire non seulement **quel** changement a eu lieu, mais **pourquoi**. Un litige se rejoue écriture par écriture.',
        'Et le **ledger** (grand livre) peut **refuser** toute transaction qui ne s’équilibre pas. Un bug qui crédite un vendeur sans débiter personne est arrêté à l’entrée, au lieu de créer de l’argent qu’on découvre des semaines plus tard.',
      ],
      show: full,
      states: { ledger: { badge: '+ 970 seul : refusé', status: 'warn' } },
      packets: [sale(0), { path: ['users', 'api', 'ledger'], kind: 'err', delay: 1.4, dur: 1.2, stopAt: 0.95 }, ...sale3(2.8)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un remboursement.'],
      show: full,
      quiz: {
        question: 'Un client est remboursé de 10 €. Comment l’enregistrer dans le ledger ?',
        choices: [
          'Supprimer les écritures de la vente',
          'Modifier la vente pour mettre son montant à zéro',
          'Ajouter une nouvelle transaction équilibrée qui rend l’argent au client',
          'Augmenter directement le solde du client',
        ],
        answer: 2,
        explanation:
          'On n’efface ni ne modifie jamais une écriture : on en ajoute une nouvelle, équilibrée, qui fait le mouvement inverse. La vente et le remboursement restent tous deux visibles, et chaque solde reste la somme de ses écritures.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : les comptes d’une marketplace',
      badge: 'EXERCICE',
      body: [],
      sandbox: ledger,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur le ledger.'],
      cheatsheet: {
        title: 'Le ledger',
        sections: [
          {
            heading: 'Montants',
            items: ['Entiers, dans la plus petite unité (`1000` = 10 USD).', 'Décimales selon ISO 4217 : 0 (JPY), 2 (EUR), 3 (KWD).', 'Jamais de flottants : 0,1 n’est pas exact.'],
          },
          {
            heading: 'Double-entry bookkeeping',
            items: ['Double-entry bookkeeping (partie double) : au moins deux écritures par transaction.', 'Débits = crédits : la somme fait zéro.', 'Refuser toute transaction déséquilibrée.'],
          },
          {
            heading: 'Immuable',
            items: ['Seulement des `INSERT`, jamais d’`UPDATE`.', 'Une erreur se corrige par une nouvelle écriture.', 'Solde = somme des écritures.'],
          },
          {
            heading: 'Pièges',
            items: ['Une colonne solde qu’on écrase : plus d’historique.', 'Arrondir trop tôt (commissions en fractions de centime).', 'Supposer 2 décimales pour toutes les devises.'],
          },
        ],
        questions: [
          {
            q: 'Comment stockes-tu un montant d’argent ?',
            a: 'En entier, dans la plus petite unité de la devise, avec le code de la devise à côté. Le nombre de décimales dépend de la devise (ISO 4217) : 2 pour l’euro, 0 pour le yen. Jamais en flottant, qui ne représente pas 0,1 exactement.',
          },
          {
            q: 'Pourquoi un ledger (grand livre) en double-entry bookkeeping plutôt qu’une colonne solde ?',
            a: 'Chaque mouvement dit d’où vient l’argent et où il va, et la somme de chaque transaction doit faire zéro : un bug ne peut pas créer ou perdre de l’argent sans être refusé. Les écritures ne sont jamais modifiées, donc on peut rejouer n’importe quel solde et répondre à un litige.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : un ledger qui refuse les erreurs',
      badge: 'PRATIQUE',
      body: ['Tu vois d’abord l’erreur des flottants, puis tu construis dans PostgreSQL un ledger en double-entry bookkeeping qui refuse toute transaction déséquilibrée et toute modification.'],
      practice: {
        goal: 'Un million de fois 0,10 en flottant ne fait pas 100 000. Le ledger accepte une vente équilibrée, refuse une écriture seule et un `UPDATE`, et chaque solde se recalcule à partir des écritures.',
        needs: ['labo'],
        minutes: 20,
        steps: [
          {
            text: 'Démarre le labo.',
            code: 'cd lab\ndocker compose up -d --build --wait',
          },
          {
            text: 'Additionne un million de fois 0,10 en flottant (`float8`), et un million de fois 10 centimes en entiers.',
            code: 'docker compose exec db psql -U lab -c "SELECT 0.1::float8 + 0.2::float8 = 0.3::float8 AS egal, sum(0.10::float8) AS total_float, sum(10) AS total_centimes FROM generate_series(1, 1000000)"',
          },
          {
            text: 'Crée le ledger : une table d’écritures en centimes, un **trigger** (déclencheur) vérifié au `COMMIT` qui refuse toute transaction dont la somme n’est pas zéro, et un autre qui interdit `UPDATE` et `DELETE`. Colle tout le bloc d’un coup.',
            code: `docker compose exec -T db psql -U lab <<'SQL'
CREATE TABLE ecritures (
  id bigserial PRIMARY KEY,
  transaction_id text NOT NULL,
  compte text NOT NULL,
  montant bigint NOT NULL
);
CREATE FUNCTION verifie_equilibre() RETURNS trigger AS $$
BEGIN
  IF (SELECT sum(montant) FROM ecritures WHERE transaction_id = NEW.transaction_id) <> 0 THEN
    RAISE EXCEPTION 'transaction % déséquilibrée', NEW.transaction_id;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER equilibre AFTER INSERT ON ecritures
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verifie_equilibre();
CREATE FUNCTION interdit() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'le ledger est en ajout seul'; END $$ LANGUAGE plpgsql;
CREATE TRIGGER ajout_seul BEFORE UPDATE OR DELETE ON ecritures
  FOR EACH ROW EXECUTE FUNCTION interdit();
SQL`,
          },
          {
            text: 'Une vente de 10 € : le client perd 1 000 centimes, le vendeur en gagne 970, la commission 30.',
            code: `docker compose exec db psql -U lab -c "INSERT INTO ecritures (transaction_id, compte, montant) VALUES ('vente-1', 'client', -1000), ('vente-1', 'vendeur', 970), ('vente-1', 'commission', 30)"`,
          },
          {
            text: 'Deux bugs : créditer le vendeur sans débiter personne, puis corriger un montant en l’écrasant.',
            code: `docker compose exec db psql -U lab -c "INSERT INTO ecritures (transaction_id, compte, montant) VALUES ('bug-1', 'vendeur', 970)"\ndocker compose exec db psql -U lab -c "UPDATE ecritures SET montant = 950 WHERE compte = 'vendeur'"`,
          },
          {
            text: 'La bonne façon : la commission était de 50 centimes, pas 30. Ajoute une transaction de correction, puis calcule les soldes à partir des écritures.',
            code: `docker compose exec db psql -U lab -c "INSERT INTO ecritures (transaction_id, compte, montant) VALUES ('correction-1', 'vendeur', -20), ('correction-1', 'commission', 20)"\ndocker compose exec db psql -U lab -c "SELECT compte, sum(montant) AS solde FROM ecritures GROUP BY compte ORDER BY compte"\ndocker compose exec db psql -U lab -c "SELECT * FROM ecritures ORDER BY id"`,
          },
        ],
        check: [
          'Étape 2 : `egal` vaut `f`, `total_float` vaut `100000.00000133288`, `total_centimes` vaut exactement `10000000`.',
          'Étape 4 : `INSERT 0 3`.',
          'Étape 5 : `ERROR: transaction bug-1 déséquilibrée`, puis `ERROR: le ledger est en ajout seul`. Rien n’a changé dans la table.',
          'Étape 6 : soldes `client` −1000, `commission` 50, `vendeur` 950 ; la liste garde la vente d’origine et sa correction (la transaction refusée n’y est pas).',
        ],
        more: [
          'Écris le remboursement complet de la vente sous forme d’une nouvelle transaction équilibrée, puis vérifie que tous les soldes reviennent à zéro.',
          'Que se passe-t-il si une transaction de trois écritures est envoyée en trois `INSERT` séparés, chacun dans sa propre transaction SQL ? Et dans un seul `BEGIN … COMMIT` ?',
        ],
      },
    },
  ],
}
