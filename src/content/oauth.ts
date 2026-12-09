import { Laptop } from 'lucide-react'
import type { PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { oauthNodes, oauthSim } from './sims/oauthSim'

const edges = oauthSim.edges({ placed: {}, settings: {} })
const base = ['user', 'app', 'auth', 'photos', 'e-user-app', 'e-user-auth', 'e-app-auth', 'e-app-photos', 'l-user']
const withEvil = [...base, 'evil', 'e-user-evil', 'e-evil-auth', 'l-evil']

const codeFlow = (delay: number): PacketSpec[] => [
  { path: ['user', 'app'], kind: 'req', delay, dur: 0.8 },
  { path: ['user', 'auth', 'user'], kind: 'hs', delay: delay + 0.8, dur: 1.6 },
  { path: ['user', 'app'], kind: 'req', delay: delay + 2.4, dur: 0.8 },
  { path: ['app', 'auth', 'app'], kind: 'hs', delay: delay + 3.2, dur: 1.4 },
  { path: ['app', 'photos', 'app'], kind: 'req', returnKind: 'res', delay: delay + 4.6, dur: 1.4 },
]

export const oauth: Lesson = {
  id: 'oauth',
  chapter: 'Architecture & sécurité',
  chapterIndex: 5,
  title: 'OAuth 2.0 et single sign-on',
  summary: 'Donner à une appli l’accès à une partie de ses données sans lui confier son mot de passe.',
  minutes: 14,
  level: 'Intermédiaire',
  scene: {
    nodes: oauthNodes,
    edges,
    labels: [
      { id: 'l-user', node: 'user', text: 'toi', icon: Laptop, dy: 88 },
      { id: 'l-evil', node: 'evil', text: 'appli malveillante', icon: Laptop, dy: 88 },
    ],
  },
  objectives: [
    { text: 'Pourquoi ne jamais partager son mot de passe', atStep: 1 },
    { text: 'L’authorization code flow', atStep: 3 },
    { text: 'PKCE et les scopes', atStep: 5 },
    { text: 'OpenID Connect et le single sign-on', atStep: 6 },
  ],
  steps: [
    {
      short: 'Mot de passe',
      title: '« Donne-moi ton mot de passe »',
      badge: 'PROBLÈME',
      body: [
        'PhotoPrint veut imprimer tes photos, stockées chez un service photo. Solution naïve : lui donner ton mot de passe.',
        'PhotoPrint a alors **tout** ton compte, pour toujours. Pour lui retirer l’accès, il faut changer de mot de passe… et le redonner aux autres applis. Et si PhotoPrint se fait pirater, ton compte part avec.',
      ],
      show: base,
      states: { app: { badge: 'connaît ton mot de passe', status: 'hot' } },
      packets: [{ path: ['user', 'app'], kind: 'err', delay: 0, dur: 0.8 }, { path: ['app', 'auth', 'app'], kind: 'req', delay: 0.8, dur: 1.4 }, { path: ['app', 'photos', 'app'], kind: 'req', delay: 2.2, dur: 1.4 }],
    },
    {
      short: 'Rôles',
      title: 'OAuth : déléguer un accès',
      badge: 'CONCEPT',
      body: [
        'OAuth 2.0 sépare quatre rôles : **toi** (le **resource owner**, propriétaire), **PhotoPrint** (le client), l’**authorization server** (serveur d’autorisation) du service photo, et l’**API Photos** (le **resource server**, serveur de ressources).',
        'Tu te connectes **chez le service photo**, qui te demande : « PhotoPrint veut lire tes photos, d’accord ? ». PhotoPrint reçoit un **access token** (jeton d’accès) limité, révocable, sans jamais voir ton mot de passe.',
      ],
      show: base,
      states: { auth: { badge: 'PhotoPrint veut lire tes photos', status: 'ok' } },
      packets: codeFlow(0),
    },
    {
      short: 'Code',
      title: 'L’authorization code flow',
      badge: 'À RETENIR',
      body: [
        'C’est l’**authorization code flow** (flux avec code d’autorisation). 1) PhotoPrint te redirige vers l’authorization server. 2) Tu te connectes et acceptes. 3) Le serveur te redirige vers PhotoPrint avec un **code** à usage unique et de courte durée (10 minutes au plus recommandées). 4) PhotoPrint échange ce code contre un **token** (jeton), directement auprès du serveur. 5) Il appelle l’API avec le token.',
        'Le token ne passe jamais par ton navigateur ni par une URL : PhotoPrint le reçoit directement de l’authorization server, dans la réponse à sa requête d’échange.',
      ],
      show: base,
      labels: [{ id: 'l-redirect', node: 'app', text: 'photoprint://retour?code=Xk9…&state=7f2', tone: 'code', dx: 0, dy: -110 }],
      packets: codeFlow(0),
    },
    {
      short: 'Interception',
      title: 'Et si le code est intercepté ?',
      badge: 'PROBLÈME',
      body: [
        'Sur mobile, une autre appli peut s’enregistrer pour la même **redirect URI** (adresse de redirection) et **recevoir le code** à la place de PhotoPrint. Une appli mobile ne peut pas garder de secret : tout ce qui est dans son code peut être extrait.',
        'L’ancien **implicit flow** (flux implicite), qui renvoyait directement le token dans l’URL, est encore pire : il est déconseillé.',
      ],
      show: withEvil,
      states: { evil: { badge: 'code échangé !', status: 'hot' } },
      packets: [{ path: ['user', 'evil'], kind: 'err', delay: 0, dur: 0.8 }, { path: ['evil', 'auth', 'evil'], kind: 'err', delay: 0.8, dur: 1.4 }],
    },
    {
      short: 'PKCE',
      title: 'PKCE : prouver qu’on a lancé la demande',
      badge: 'À RETENIR',
      body: [
        'Avant la redirection, PhotoPrint tire un **secret aléatoire** et n’envoie que son **hash** (empreinte). Pour échanger le code, il doit présenter le secret lui-même : l’appli malveillante, qui n’a que le code, ne peut rien en faire.',
        'Et PhotoPrint demande un **scope** minimal (`photos.read`) : même un token volé ne permettrait pas de supprimer ton compte. PKCE est aujourd’hui obligatoire pour les applis qui ne peuvent pas garder de secret, et recommandé pour toutes les autres.',
      ],
      show: withEvil,
      states: { evil: { badge: 'code inutilisable', status: 'ok' }, auth: { badge: 'photos.read', status: 'ok' } },
      packets: [...codeFlow(0), { path: ['evil', 'auth'], kind: 'err', delay: 1.2, dur: 0.9, stopAt: 0.85 }],
    },
    {
      short: 'OIDC',
      title: '« Se connecter avec… » : OpenID Connect',
      badge: 'CONCEPT',
      body: [
        'OAuth délègue un **accès**, il ne dit pas **qui** tu es. **OpenID Connect** ajoute au même flux un **ID token** (jeton d’identité, un JWT signé : identifiant, e-mail, nom). C’est ce que font les boutons « Se connecter avec Google ».',
        'En entreprise, c’est le **single sign-on (SSO)** (authentification unique) : un **identity provider** (IdP, fournisseur d’identité : Okta, Entra ID, Keycloak) pour toutes les applis internes. Un départ, un compte désactivé, et l’accès est coupé partout.',
      ],
      show: base,
      labels: [{ id: 'l-idt', node: 'auth', text: 'id_token : { "sub": "u812", "email": "…" }', tone: 'code', dx: 0, dy: -110 }],
      packets: codeFlow(0),
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de vocabulaire.'],
      show: base,
      quiz: {
        question: 'Ton application veut juste savoir **qui** est l’utilisateur, via son compte Google. Qu’utilises-tu ?',
        choices: ['OAuth seul, avec un access token', 'OpenID Connect, et son ID token', 'Le mot de passe Google de l’utilisateur', 'Un cookie tiers'],
        answer: 1,
        explanation:
          'OAuth répond à « que peut faire cette appli ? ». OpenID Connect, construit dessus, répond à « qui est cet utilisateur ? » avec un ID token signé que l’application vérifie.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : imprimer ses photos',
      badge: 'EXERCICE',
      body: [],
      sandbox: oauthSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur OAuth.'],
      cheatsheet: {
        title: 'OAuth 2.0 et SSO',
        sections: [
          {
            heading: 'Rôles',
            items: ['Resource owner (propriétaire), client, authorization server (serveur d’autorisation), resource server (serveur de ressources).', 'Jamais de mot de passe partagé.'],
          },
          {
            heading: 'Flux',
            items: ['**Authorization code flow** (flux avec code d’autorisation) **+ PKCE** : le standard.', 'Implicit flow (flux implicite) : déconseillé.', 'Client credentials : entre serveurs, sans utilisateur.'],
          },
          {
            heading: 'Tokens',
            items: ['**Access token** (jeton d’accès) court, **scopes** minimaux.', '**Refresh token** (jeton de renouvellement) révocable.', '`state` (ou PKCE) contre la falsification de requête (CSRF).'],
          },
          {
            heading: 'Identité',
            items: ['**OIDC** : ID token (jeton d’identité, JWT).', '**SSO** (single sign-on, authentification unique) : un identity provider pour toutes les applis.'],
          },
        ],
        questions: [
          {
            q: 'Explique l’authorization code flow d’OAuth.',
            a: 'Le client redirige l’utilisateur vers l’authorization server (serveur d’autorisation), où il se connecte et consent. Le serveur redirige vers le client avec un code à usage unique ; le client l’échange directement auprès de l’authorization server, avec la preuve PKCE, contre un access token limité par des scopes, qu’il présente à l’API.',
          },
          {
            q: 'OAuth est-il un protocole d’authentification ?',
            a: 'Non : il délègue une autorisation. L’authentification vient d’OpenID Connect, qui ajoute un ID token au même flux.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : l’authorization code flow avec PKCE',
      badge: 'PRATIQUE',
      body: ['Tu joues PhotoPrint face à un authorization server de test qui tourne dans Docker : tu prépares PKCE, tu te connectes dans le navigateur, puis tu échanges le code contre des tokens.'],
      practice: {
        goal: 'Suivre les cinq étapes du flux de tes yeux : le code qui revient dans l’URL, l’échange refusé sans le bon secret PKCE, puis l’access token et l’ID token obtenus avec lui.',
        needs: ['docker', 'openssl'],
        minutes: 20,
        steps: [
          {
            text: 'Lance un authorization server de test (mock-oauth2-server, un serveur libre conçu pour les tests), puis lis sa configuration OpenID Connect : ses adresses, et les méthodes PKCE qu’il accepte.',
            code: 'docker run -d --rm --name oauth -p 8090:8080 ghcr.io/navikt/mock-oauth2-server:2.1.10\nsleep 5\ncurl -s "localhost:8090/default/.well-known/openid-configuration"',
          },
          {
            text: 'PhotoPrint prépare PKCE : un secret aléatoire, le `code_verifier`, et son hash SHA-256, le `code_challenge`. Seul le hash partira dans l’URL.',
            code: `b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
VERIFIER=$(openssl rand 32 | b64url)
CHALLENGE=$(printf '%s' "$VERIFIER" | openssl dgst -sha256 -binary | b64url)
echo "verifier : $VERIFIER"; echo "challenge : $CHALLENGE"`,
          },
          {
            text: 'Étapes 1 et 2 du flux : PhotoPrint t’envoie vers l’authorization server. Ouvre dans ton navigateur l’adresse affichée, tape `alice` comme nom d’utilisateur et valide. Le serveur te renvoie vers la redirect URI de PhotoPrint ; la page ne s’affiche pas, c’est normal : PhotoPrint n’existe pas. Regarde la barre d’adresse.',
            code: 'echo "http://localhost:8090/default/authorize?response_type=code&client_id=photoprint&redirect_uri=http://localhost:9999/retour&scope=openid%20photos.read&state=7f2&code_challenge=$CHALLENGE&code_challenge_method=S256"',
          },
          {
            text: 'Étape 3 : copie la valeur de `code` (entre `code=` et `&state`) dans une variable. Puis joue l’appli malveillante : elle a intercepté le code, mais pas le secret, et tente l’échange avec un verifier inventé.',
            code: 'CODE="colle-le-code-ici"\ncurl -s "localhost:8090/default/token" -d grant_type=authorization_code -d code=$CODE -d redirect_uri=http://localhost:9999/retour -d client_id=photoprint -d code_verifier=un-secret-invente-par-lappli-malveillante-123; echo',
          },
          {
            text: 'Étape 4 : PhotoPrint échange le même code avec le vrai `code_verifier`, directement auprès de l’authorization server.',
            code: 'REP=$(curl -s "localhost:8090/default/token" -d grant_type=authorization_code -d code=$CODE -d redirect_uri=http://localhost:9999/retour -d client_id=photoprint -d code_verifier=$VERIFIER)\necho "$REP"',
          },
          {
            text: 'Lis le contenu de l’ID token (OpenID Connect), puis fais l’étape 5 : appelle une API protégée (ici `userinfo`) avec l’access token, et avec un token inventé.',
            code: `IDT=$(echo "$REP" | sed -n 's/.*"id_token" : "\\([^"]*\\)".*/\\1/p')
AT=$(echo "$REP" | sed -n 's/.*"access_token" : "\\([^"]*\\)".*/\\1/p')
echo $IDT | cut -d. -f2 | tr '_-' '/+' | awk '{ while (length($0) % 4) $0 = $0 "="; print }' | openssl base64 -d -A; echo
curl -s -H "Authorization: Bearer $AT" "localhost:8090/default/userinfo"; echo
curl -s -o /dev/null -w "%{http_code}\\n" -H "Authorization: Bearer invente" "localhost:8090/default/userinfo"`,
          },
          { text: 'Arrête le serveur de test.', code: 'docker stop oauth' },
        ],
        check: [
          'La configuration annonce `"code_challenge_methods_supported" : [ "plain", "S256" ]`.',
          'Après la connexion, la barre d’adresse affiche `http://localhost:9999/retour?code=…&state=7f2` : le code passe par le navigateur, le token jamais.',
          'L’échange avec le verifier inventé est refusé : `"error" : "invalid_grant"`, avec `invalid_pkce: code_verifier does not compute to code_challenge from request`.',
          'Avec le vrai verifier, la réponse contient un `access_token`, un `id_token`, un `refresh_token` et `"expires_in" : 3599`. L’ID token contient `"sub":"alice"` et `"aud":"photoprint"` ; `userinfo` répond avec `alice`, et `401` pour le token inventé.',
        ],
        more: [
          'Relance l’étape 3 avec `code_challenge_method=plain` et `code_challenge=$VERIFIER` : qu’est-ce qui change pour un attaquant qui lit l’URL ?',
          'Dans le formulaire de connexion, ajoute des claims (par exemple `{"email": "alice@example.com"}`) et regarde où ils apparaissent dans l’ID token.',
        ],
      },
    },
  ],
}
