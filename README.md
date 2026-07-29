# SANAD Industrie 4.0

SANAD est une plateforme de supervision industrielle pour une ligne de
concassage. Elle relie la télémétrie MQTT, PostgreSQL, un jumeau de procédé,
la maintenance et la documentation technique dans une interface de conduite
unique.

Le produit distingue explicitement trois états différents :

- API accessible ;
- canal WebSocket connecté ;
- mesures capteur réellement fraîches.

Une connexion réseau active ne masque donc jamais un capteur silencieux.

## Capacités

- synoptique SCADA enrichi avec topologie amont-aval ;
- cartes dédiées à chaque équipement et illustrations cohérentes ;
- mesures vibration, température et débit en temps réel ;
- détection de seuil, tendance, silence capteur et risque de cascade ;
- historique PostgreSQL paginé par actif ;
- registre d’incidents avec acquittement, affectation, diagnostic et clôture ;
- import PDF, TXT, Markdown et DOCX lié à un équipement ;
- diagnostic contextualisé par capteurs, incidents, topologie et documentation ;
- indicateurs consolidés pour le responsable de production ;
- authentification JWT et droits opérateur, maintenance, manager et admin ;
- migrations Alembic, tests automatisés et démarrage conteneurisé.

## Architecture

```text
Machine distante / capteurs
          |
          | MQTT QoS 1
          v
      Mosquitto
          |
          v
  Subscriber Python --------> PostgreSQL 16
                                  |
                     +------------+-------------+
                     |                          |
                  FastAPI                 Alembic / rétention
                     |
              REST + WebSocket
                     |
                 Next.js 15
```

Le backend ne génère aucune donnée en arrière-plan. En production, les
mesures affichées proviennent du subscriber MQTT. Les routes de simulation
restent disponibles pour les tests contrôlés, mais ne sont pas exposées comme
action opérateur dans l’interface.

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

`clients.sanad.seed` est idempotent. Il met à jour les sept actifs et ajoute
uniquement les liaisons manquantes.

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
reconnexion si le broker distant est temporairement inaccessible.

### Docker Compose

Après avoir généré `mosquitto_conf/passwd` :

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
- santé : <http://localhost:8000/health>
- disponibilité : <http://localhost:8000/ready>

`/health` indique que le processus API répond. `/ready` vérifie PostgreSQL,
la présence des actifs et signale séparément une télémétrie `ok`, `stale` ou
`empty`.

## Authentification et rôles

En développement, `AUTH_ENABLED=false` permet un démarrage immédiat. Pour une
installation de site :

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
la session du navigateur et expirent selon `AUTH_TOKEN_MINUTES`.

Avec Docker Compose :

```bash
docker compose exec backend python -m scripts.create_user admin \
  --name "Administrateur SANAD" \
  --role admin
```

## Utilisation

### Supervision

La première ligne affiche l’état global, le nombre d’actifs, les canaux frais
et les alarmes de seuil. Le synoptique montre le flux matière. Une pastille
grise et la mention « capteur silencieux » indiquent une perte de fraîcheur,
même si le WebSocket reste connecté.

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

### Diagnostic assisté

Le diagnostic utilise toujours les données internes disponibles. Sans clé
externe, il produit une analyse déterministe, traçable et prudente. Avec
`GROQ_API_KEY`, la formulation est enrichie par le modèle configuré dans
`GROQ_MODEL`, mais seules les preuves fournies sont autorisées.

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

## Publisher distantOAS 3.1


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

Valeurs acceptées pour `sensor_type` :

- `vibration`
- `temperature`
- `throughput`

Le subscriber privilégie `asset_code`, ce qui évite un mauvais rattachement
si les identifiants numériques diffèrent entre deux installations. Les
livraisons QoS 1 dupliquées avec le même actif, canal et timestamp sont
ignorées.

Test direct :

```bash
mosquitto_sub \
  -h "$MQTT_BROKER_HOST" \
  -p "$MQTT_BROKER_PORT" \
  -u "$MQTT_USERNAME" \
  -P "$MQTT_PASSWORD" \
  -t 'sensors/#' -v
```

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
```

Validation de migration :

```bash
venv/bin/python -m scripts.migrate
```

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

Contrôler dans cet ordre :

```bash
tail -f logs/subscriber.log
curl http://localhost:8000/ready
curl http://localhost:8000/analytics/overview
```

Si `/ready` indique `telemetry: stale`, le frontend fonctionne mais aucune
mesure fraîche n’arrive dans PostgreSQL.

### Port 8000 occupé

```bash
ss -ltnp | grep ':8000'
```

Arrêter le processus existant ou lancer temporairement l’API sur un autre port,
puis adapter `NEXT_PUBLIC_API_URL` et `NEXT_PUBLIC_WS_URL`.

### Réinitialiser uniquement le schéma

Ne pas supprimer les volumes pour corriger une migration. Exécuter :

```bash
venv/bin/python -m scripts.migrate
```

Le script reconnaît une ancienne base SANAD sans table `alembic_version`, la
marque au bon niveau, puis applique uniquement les migrations additives.
