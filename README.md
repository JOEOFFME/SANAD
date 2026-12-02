# SANAD Industrie 4.0

SANAD est une plateforme de supervision industrielle pour une ligne de
concassage. Elle relie la télémétrie MQTT, PostgreSQL, un jumeau de procédé,
la maintenance et la documentation technique dans une interface de conduite
unique.

Le produit distingue explicitement quatre états différents :

- API accessible ;
- subscriber actif et connecté au broker ;
- publisher terrain réellement actif ;
- mesures capteur réellement fraîches.

Une connexion réseau active ne masque donc jamais un capteur silencieux.

## Capacités

- synoptique SCADA enrichi avec topologie amont-aval éditable ;
- ligne de concassage par défaut conservée, avec création et modification
  dynamique des machines ;
- catalogue de 12 familles minières et illustrations industrielles cohérentes ;
- nombre, type, unité et seuils des capteurs configurables par actif ;
- jumeau 3D interactif de la ligne avec états live et flux matière ;
- cartes dédiées à chaque équipement et illustrations cohérentes ;
- mesures standard ou personnalisées en temps réel ;
- détection de seuil, tendance, silence capteur et risque de cascade ;
- historique PostgreSQL paginé par actif ;
- registre d’incidents avec acquittement, affectation, diagnostic et clôture ;
- import PDF, TXT, Markdown et DOCX lié à un équipement ;
- agent autonome outillé avec contexte, mémoire et audit de chaque appel ;
- indicateurs consolidés pour le responsable de production ;
- authentification JWT et droits opérateur, maintenance, manager et admin ;
- limitation des tentatives de connexion et secrets obligatoires en production ;
- heartbeat d’ingestion, compteurs de messages et centre de santé opérateur ;
- rétention télémétrique par lots et contrôle quotidien conteneurisé ;
- migrations Alembic, tests automatisés et démarrage conteneurisé ;
- présentation commerciale publique avec captures réelles, architecture,
  déploiement, modèle économique et calcul ROI interactif.

## Architecture

![SANAD telemetry architecture](docs/sanad-architecture.svg)


```text
Machine distante / capteurs
          |
          | MQTT QoS 1
          v
      Mosquitto
          |
          v
  Subscriber Python --------> PostgreSQL 16
    | heartbeat                 | mesures + état d'ingestion
                                  |
                     +------------+-------------+
                     |                          |
                  FastAPI                 Alembic / configuration
                     |
       REST + SSE + agent outillé
                     |
           Proxy même origine Next.js 15
```

Le navigateur appelle uniquement l'origine du frontend (`/api`). Next.js
relaie ces requêtes vers FastAPI côté serveur, y compris le flux SSE de
télémétrie. Une URL HTTPS publiée par tunnel n'essaie donc jamais de joindre
`localhost:8000` sur le poste du visiteur.

Le backend ne génère aucune donnée en arrière-plan. En production, les
mesures affichées proviennent du subscriber MQTT. Les routes de simulation
restent disponibles pour les tests contrôlés, mais ne sont pas exposées comme
action opérateur dans l’interface.

## Rapport d'avancement

Le rapport complet de référence du projet, rédigé en LaTeX et compilé en PDF,
est disponible dans
[`docs/Rapport_complet_SANAD_2026-08-17.pdf`](docs/Rapport_complet_SANAD_2026-08-17.pdf).
Sa source et ses instructions de compilation sont dans
[`docs/rapport-complet-2026-08-17/`](docs/rapport-complet-2026-08-17/).

Le rapport illustré de la validation du 11 août 2026 est disponible dans
[`docs/Rapport_avancement_SANAD_2026-08-11.pdf`](docs/Rapport_avancement_SANAD_2026-08-11.pdf).
Ses captures, benchmarks et source A4 sont conservés dans
[`docs/rapport-avancement-2026-08-11/`](docs/rapport-avancement-2026-08-11/).

La présentation commerciale courte reste séparée du rapport et se consulte
dans l'application via `/presentation`.

## Prérequis

Mode local :

- Python 3.12 ;
- Node.js 20 ou 22 ;
- PostgreSQL 16 ;
- Mosquitto 2 ;
- npm.

Mode conteneur :

- Docker Engine ;
- plugin Docker Compose v2.

## Installation locale

Depuis la racine du dépôt :

```bash
cp .env.example .env
python3 -m venv venv
venv/bin/python -m pip install --upgrade pip
venv/bin/python -m pip install -r requirements-dev.txt

cd frontend
npm ci
cd ..
```

Adapter au minimum ces valeurs dans `.env` :

```dotenv
DATABASE_URL=postgresql://sanad:devpass@localhost/sanaddb
MQTT_BROKER_HOST=192.168.137.1
MQTT_BROKER_PORT=1883
MQTT_USERNAME=sanad_iot
MQTT_PASSWORD=change_me
AUTH_ENABLED=true
AUTH_SECRET_KEY=valeur-generee-par-openssl
```

Ne jamais versionner `.env`, `mosquitto_conf/passwd` ou une clé API.

### Base de données

Pour créer PostgreSQL avec Docker :

```bash
sudo docker run -d \
  --name sanad-postgres \
  --restart unless-stopped \
  -e POSTGRES_USER=sanad \
  -e POSTGRES_PASSWORD=devpass \
  -e POSTGRES_DB=sanaddb \
  -p 5432:5432 \
  -v sanad_postgres_data:/var/lib/postgresql/data \
  postgres:16
```

Appliquer le schéma et synchroniser les actifs sans effacer l’historique :

```bash
venv/bin/python -m scripts.migrate
venv/bin/python -m clients.sanad.seed
```

`clients.sanad.seed` est idempotent. Il garantit les sept actifs initiaux,
leurs 21 canaux, leurs positions et les sept liaisons, sans écraser les seuils
ou positions modifiés ensuite par un administrateur.

### Mosquitto local

Générer le fichier de mots de passe à partir de `.env` :

```bash
./scripts/setup_mqtt_password.sh
```

Puis lancer le broker :

```bash
sudo docker run -d \
  --name mosquitto \
  --restart unless-stopped \
  -p 1883:1883 \
  -v "$PWD/mosquitto_conf:/mosquitto/config" \
  eclipse-mosquitto:2
```

Si le publisher est sur une autre machine, `MQTT_BROKER_HOST` doit être
l’adresse du broker joignable depuis la machine SANAD. `sudo` ne corrige pas
une erreur MQTT `not authorised` : il faut fournir les bons identifiants.

## Démarrage

### Trois terminaux

Terminal 1, backend :

```bash
venv/bin/python -m scripts.migrate
venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Terminal 2, frontend :

```bash
cd frontend
npm run dev
```

Terminal 3, subscriber :

```bash
venv/bin/python -m data.mqtt.machine2_subscriber
```

Sur un bureau GNOME, la commande suivante ouvre directement les trois onglets :

```bash
./scripts/run_dev_terminals.sh
```

Le lanceur supervisé reste également disponible :

```bash
./scripts/run_all.sh
```

Le subscriber utilise une connexion MQTT asynchrone et continue à tenter une
reconnexion si le broker distant est temporairement inaccessible. Son client
MQTT possède une session durable QoS 1 et publie un heartbeat en base toutes
les cinq secondes.

### Docker Compose

Docker Compose démarre uniquement avec des secrets explicites. Définir au
minimum `POSTGRES_PASSWORD`, `MQTT_PASSWORD` et une valeur
`AUTH_SECRET_KEY` générée par `openssl rand -hex 32`, puis générer
`mosquitto_conf/passwd` :

```bash
docker compose up --build -d
docker compose ps
docker compose logs -f backend subscriber
```

Arrêt :

```bash
docker compose down
```

Suppression des volumes de données, uniquement si une remise à zéro complète
est réellement souhaitée :

```bash
docker compose down -v
```

## Accès

- interface : <http://localhost:3000>
- API : <http://localhost:8000>
- documentation OpenAPI : <http://localhost:8000/docs>
- présentation minière : <http://localhost:3000/presentation>
- santé : <http://localhost:8000/health>
- disponibilité : <http://localhost:8000/ready>
- état opérationnel détaillé : <http://localhost:8000/system/status>

`/health` indique que le processus API répond. `/ready` vérifie PostgreSQL,
les actifs, l’authentification, le heartbeat du subscriber et la fraîcheur des
mesures. `/system/status` est authentifié et ajoute latence DB, compteurs MQTT,
état agent, incidents et documents.

## Authentification et rôles

L’authentification est activée par défaut. Pour une installation de site :

```bash
openssl rand -hex 32
```

Placer le résultat dans `AUTH_SECRET_KEY`, puis définir :

```dotenv
AUTH_ENABLED=true
AUTH_SECRET_KEY=valeur-generee
```

Créer le premier administrateur avant le démarrage :

```bash
venv/bin/python -m scripts.create_user admin \
  --name "Administrateur SANAD" \
  --role admin
```

Le mot de passe est demandé sans être affiché et doit contenir au moins
12 caractères.

| Rôle | Lecture | Déclarer incident | Gérer incident | Documents | Administration |
|---|---:|---:|---:|---:|---:|
| operator | oui | oui | non | lecture | non |
| maintenance | oui | oui | oui | oui | non |
| manager | oui | non | non | lecture | non |
| admin | oui | oui | oui | oui | oui |

Les mots de passe sont hachés avec Argon2. Les sessions JWT sont stockées dans
la session du navigateur et expirent selon `AUTH_TOKEN_MINUTES`. Cinq échecs
de connexion dans la fenêtre configurée déclenchent par défaut un verrouillage
de dix minutes. Les paramètres `AUTH_LOGIN_MAX_ATTEMPTS`,
`AUTH_LOGIN_WINDOW_SECONDS` et `AUTH_LOGIN_LOCKOUT_SECONDS` permettent
d’adapter cette politique.

L'installation locale actuellement provisionnée utilise `admin` / `pass` pour
la démonstration sur `127.0.0.1`. Ce mot de passe court ne doit jamais être
conservé si le service est exposé sur le réseau. Relancer `scripts.create_user`
avec l'identifiant `admin` permet de le remplacer par un secret d'au moins 12
caractères.

Avec Docker Compose :

```bash
docker compose exec backend python -m scripts.create_user admin \
  --name "Administrateur SANAD" \
  --role admin
```

## Utilisation

### Centre de santé

Cliquer sur l’état **Plateforme SANAD** dans la barre supérieure. Le panneau
distingue six composants : API, PostgreSQL, subscriber MQTT, publisher
terrain, flux SSE de l’écran et agent industriel. Il affiche également les
messages reçus, enregistrés et rejetés. Ainsi, « Connecté au broker » et
« Aucune trame récente » peuvent être vrais simultanément sans laisser croire
à une panne du dashboard.

### Supervision

La première ligne affiche l’état global, le nombre d’actifs, les canaux frais
et les alarmes de seuil. Le synoptique montre le flux matière. Une pastille
grise et la mention « capteur silencieux » indiquent une perte de fraîcheur,
même si le flux temps réel reste connecté.

### Éditeur dynamique de ligne

La configuration initiale **Ligne de concassage** et ses sept actifs restent
disponibles après migration. Un administrateur peut ensuite faire évoluer le
procédé sans modifier le code :

1. Cliquer sur **Nouveau** pour choisir une famille de machine, son code, son
   nom et une quantité. Une opération accepte jusqu’à 50 actifs et peut être
   répétée sans limite globale.
2. Ajouter jusqu’à 30 canaux par actif. Le type peut venir du catalogue ou
   être saisi librement, par exemple `acoustic_emission`.
3. Définir pour chaque canal un identifiant stable, un libellé, une unité, un
   seuil bas, un seuil haut et son état actif.
4. Sélectionner une machine puis cliquer sur **Modifier** pour ajouter un
   capteur installé ultérieurement ou réviser ses seuils. Conserver le même
   identifiant de canal préserve le rattachement à son historique.
5. Passer en **Éditer flux** pour déplacer les nœuds, relier ou délier les
   équipements et enregistrer la disposition. Une liaison incompatible ou
   cyclique porte un avertissement directement sur l’arête.
6. Utiliser **Remplacer** quand une machine physique change: le même actif
   conserve sa position, ses liaisons, ses mesures historiques, ses incidents
   et ses documents, tandis que son identité technique et ses canaux actifs
   sont remplacés dans une transaction. Un motif est obligatoire et l’action
   est inscrite dans le journal de cycle de vie.
7. Utiliser **Supprimer** uniquement pour retirer définitivement un actif.
   SANAD affiche d’abord l’impact exact (mesures, capteurs, incidents,
   documents, mémoires et liaisons), exige un motif et la saisie exacte du code
   de la machine. Les exécutions agent restent conservées dans l’audit, sans
   lien vers l’actif supprimé.

Le catalogue reste dans le panneau gauche sur desktop. Sur mobile, il est
intégré au tiroir **Nouveau** afin de conserver toute la largeur utile.

### Jumeau 3D

La vue **Jumeau 3D** charge un assemblage GLB PBR détaillé de la ligne :
trémie, convoyeurs sur charpente, tour de transfert, chutes, concasseurs,
passerelles, accès maintenance et crible. Les sept actifs restent
sélectionnables séparément, tandis que leurs liaisons sont portées par les
équipements physiques du procédé. Les couleurs d’état proviennent des
dernières mesures reçues : bleu nominal, ambre pour un risque, rouge pour une
alarme et gris pour un actif hors ligne ou sans données.

Les vues isométrique, dessus et ligne facilitent l’inspection. Un actif peut
être sélectionné dans la scène ou dans le registre latéral afin d’afficher ses
valeurs vibration, température et débit, puis d’ouvrir son dossier complet.
Les particules de flux suivent les bandes et les chutes réelles et ne circulent
que lorsque la télémétrie correspondante est fraîche.

Le modèle source est généré avec Blender, puis consolidé en huit assemblages
pour limiter les appels de rendu dans le navigateur :

```bash
blender --background --python scripts/generate_connected_plant.py
blender --background --python scripts/render_connected_plant.py
cd frontend && npm run test:3d
```

Le GLB produit se trouve dans
`frontend/public/models/sanad-connected-plant.glb`. Le test contrôle le rendu
desktop et mobile, le cadrage, les pixels du canvas, la rotation, la sélection
d’un actif et la disponibilité du fichier 3D.

### Équipements

Sélectionner un actif pour consulter :

- l’historique réel conservé dans PostgreSQL ;
- les dernières tendances ;
- les relations amont et aval ;
- la portée d’une panne en cascade ;
- les incidents liés ;
- les documents indexés ;
- le diagnostic contextualisé.

Un document importé est dédupliqué par SHA-256. La suppression efface le
fichier et son texte extrait, puis met à jour la référence documentaire de
l’actif.

### Détection prédictive de dérive

La page **Performance opérationnelle** contient le panneau **Dérives
prédictives**. Pour chaque canal actif, SANAD utilise une pente robuste aux
valeurs aberrantes, la cohérence directionnelle, la durée observée et la
fraîcheur des mesures. Une pré-alerte n’est affichée que si le franchissement
d’un seuil est estimé dans l’horizon configuré et si la confiance dépasse le
seuil configuré.

Les états sont distincts : **stable**, **à surveiller**, **pré-alerte**, **seuil
franchi**, **historique insuffisant** et **donnée ancienne**. Une donnée
ancienne ou un historique court ne produit jamais une prédiction artificielle.
L’agent dispose du même outil `predict_sensor_drift`; une pré-alerte confirmée
peut déclencher une analyse contextualisée avec ETA, pente, seuil, incidents,
documentation et relations de procédé.

Paramètres principaux dans `.env` : `DRIFT_FORECAST_HOURS`,
`DRIFT_MIN_POINTS`, `DRIFT_MIN_OBSERVATION_SECONDS`,
`DRIFT_CONFIDENCE_THRESHOLD` et `DRIFT_SCAN_INTERVAL_SECONDS`.

Contrôle direct :

```bash
curl -H "Authorization: Bearer $SANAD_TOKEN" \
  'http://localhost:8000/analytics/drift?forecast_hours=24'
```

### Agent opérationnel

Le superviseur revoit chaque actif toutes les 30 minutes et entre immédiatement
sur un incident ou un état non nominal. Ses outils lisent la télémétrie, les
courbes, les incidents, les relations amont-aval, la documentation et la
mémoire persistante. Chaque appel enregistre arguments, résultat, durée et
statut.

Le raisonnement utilise uniquement les preuves internes et le modèle configuré
par `GROQ_API_KEY` et `GROQ_MODEL`. Si le modèle est absent, inaccessible ou
contredit le niveau de risque déterministe, aucune réponse n’est publiée. Le
badge flottant indique alors explicitement que le modèle est indisponible.

Les séries complètes restent enregistrées dans l'audit des outils, tandis que
le modèle reçoit leurs statistiques et tendances utiles. La synthèse finale
utilise le mode JSON de Groq, et une limitation temporaire du fournisseur est
retentée avec un délai borné. Une sortie mal formée ou contradictoire reste
donc invisible pour l'opérateur.

Une perte pure de télémétrie est traitée sans LLM : SANAD publie uniquement le
constat déterministe des canaux silencieux et les vérifications de chaîne MQTT.
Le modèle reste réservé aux incidents, questions opérateur, dépassements de
seuil et risques de cascade. Les revues périodiques sans nouveau diagnostic ne
polluent pas la mémoire persistante.

Le système ne conseille jamais de contourner un interverrouillage et rappelle
la consignation avant inspection mécanique.

### Incidents

Un opérateur déclare les faits observables, le niveau de risque et un
responsable. La maintenance acquitte l’événement, enregistre le diagnostic et
les actions, puis clôture l’intervention. Diagnostic et actions correctives
sont obligatoires avant clôture.

### Performance

La vue responsable consolide, sur 8 heures, 24 heures ou 7 jours :

- actifs nominaux, en alerte ou hors ligne ;
- disponibilité des canaux ;
- débit instantané moyen uniquement sur données fraîches ;
- volume de mesures enregistré ;
- incidents ouverts et non acquittés.

## Publisher distant

Le payload attendu sur `sensors/{asset_id}` est :

```json
{
  "asset_id": 3,
  "asset_code": "HP400",
  "sensor_type": "vibration",
  "value": 4.2,
  "unit": "mm/s",
  "timestamp": "2026-07-29T10:15:00+00:00"
}
```

`sensor_type` doit contenir l’**identifiant du canal** configuré dans
**Modifier**, par exemple `vibration`, `motor_power` ou
`acoustic_emission`. Il n’existe plus de liste fermée. Le subscriber rejette
un canal non déclaré pour éviter de mélanger une trame inconnue avec l’état
opérationnel d’un actif.

Le subscriber privilégie `asset_code`, ce qui évite un mauvais rattachement
si les identifiants numériques diffèrent entre deux installations. Les
livraisons QoS 1 dupliquées avec le même actif, canal et timestamp sont
ignorées par une contrainte unique PostgreSQL. Le subscriber rejette également
une unité différente de la configuration, un identifiant numérique incohérent
avec le topic, une valeur non finie, un timestamp trop futur ou un payload trop
volumineux. Les limites sont configurables dans `.env`.

Le publisher de développement recharge la liste des actifs et capteurs toutes
les 30 secondes. Pour un publisher terrain externe, appliquer la même
configuration dans l’automate ou la passerelle et conserver les identifiants
de canaux définis dans SANAD.

Test direct :

```bash
mosquitto_sub \
  -h "$MQTT_BROKER_HOST" \
  -p "$MQTT_BROKER_PORT" \
  -u "$MQTT_USERNAME" \
  -P "$MQTT_PASSWORD" \
  -t 'sensors/#' -v
```

Test complet sans ajouter de fausse mesure :

```bash
venv/bin/python -m scripts.mqtt_smoke
venv/bin/python -m scripts.check_subscriber_health
```

Le smoke test republie volontairement une mesure déjà connue et vérifie le
trajet broker → subscriber → contrainte d’idempotence PostgreSQL.

## Qualité

Tests backend :

```bash
venv/bin/python -m pytest -q
```

Validation frontend :

```bash
cd frontend
npm run typecheck
npm run lint
npm run build
npm run test:shell
npm run test:operations
npm run test:editor
npm run test:health
npm run test:presentation
npm run test:3d
npm run audit:performance
```

Benchmark API reproductible :

```bash
SANAD_BENCHMARK_PASSWORD='mot-de-passe' \
  venv/bin/python -m scripts.benchmark_platform --samples 30
```

Validation de migration et absence de dérive ORM :

```bash
venv/bin/python -m scripts.migrate
venv/bin/alembic check
```

La colonne d’identifiant des mesures est en `BIGINT`. Une contrainte unique
sur actif, canal et timestamp protège l’idempotence même avec plusieurs
livraisons QoS.

La rétention est réglée à 30 jours par défaut. Le service Docker `retention`
supprime les anciennes mesures par lots de 10 000 une fois par jour. Modifier
`TELEMETRY_RETENTION_DAYS`, `RETENTION_BATCH_SIZE` ou
`RETENTION_RUN_INTERVAL_SECONDS` selon la capacité du site.

## Sauvegarde

Sauvegarde PostgreSQL :

```bash
sudo docker exec sanad-postgres \
  pg_dump -U sanad -d sanaddb -Fc \
  > "sanad-$(date +%Y%m%d-%H%M).dump"
```

Restauration dans une base vide :

```bash
pg_restore --clean --if-exists \
  --dbname=postgresql://sanad:devpass@localhost/sanaddb \
  sanad-YYYYMMDD-HHMM.dump
```

Sauvegarder également le volume ou le dossier `data/documents`.

## Dépannage

### `No route to host`

Le broker configuré n’est pas joignable. Vérifier l’adresse IP, le même réseau,
le pare-feu et le port 1883 :

```bash
ip route
nc -vz 192.168.137.1 1883
```

### `Connection Refused: not authorised`

Vérifier `MQTT_USERNAME`, `MQTT_PASSWORD` et le fichier Mosquitto `passwd`.
Relancer le broker après modification.

### Dashboard connecté mais sans rafraîchissement

Ouvrir d’abord **Plateforme SANAD** dans la barre supérieure, puis contrôler :

```bash
tail -f logs/subscriber.log
curl http://localhost:8000/ready
venv/bin/python -m scripts.check_subscriber_health
```

`subscriber: connected` avec `telemetry: stale` signifie que le frontend, le
backend, le broker et le subscriber fonctionnent, mais que le publisher
terrain n’envoie aucune mesure fraîche. `subscriber: stale` ou `disconnected`
indique au contraire un défaut du processus d’ingestion ou de sa connexion au
broker.

### Port 8000 occupé

```bash
ss -ltnp | grep ':8000'
```

Arrêter le processus existant ou lancer temporairement l’API sur un autre port,
puis adapter `API_PROXY_TARGET` dans `frontend/.env.local` et reconstruire le
frontend.

### Tunnel public sans réponse

Le frontend et le backend doivent être démarrés avant la publication du port
3000. Vérifier d'abord la passerelle locale :

```bash
curl http://localhost:3000/api/auth/config
curl http://localhost:3000/api/health
```

Si ces deux commandes répondent mais que l'URL `devtunnels.ms` reste en attente,
le tunnel VS Code est suspendu ou obsolète. Dans le panneau **Ports**, supprimer
l'ancien transfert, transférer à nouveau le port 3000 et choisir la visibilité
privée ou publique adaptée au site.

### Réinitialiser uniquement le schéma

Ne pas supprimer les volumes pour corriger une migration. Exécuter :

```bash
venv/bin/python -m scripts.migrate
```

Le script reconnaît une ancienne base SANAD sans table `alembic_version`, la
marque au bon niveau, puis applique uniquement les migrations additives.
