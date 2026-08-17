# Rapport d'avancement SANAD - 11 août 2026

Ce dossier contient les sources vérifiables du rapport de mise à niveau :

- `index.html` : version A4 source du document ;
- `assets/` : captures réelles de la plateforme et logo ;
- `api-performance.json` : benchmark authentifié de l'API, 25 mesures par route ;
- `browser-performance.json` : audit des pages sur le build frontend de production ;
- `../Rapport_avancement_SANAD_2026-08-11.pdf` : livrable PDF final.

Les chiffres fonctionnels proviennent de la base utilisée pendant la validation :
10 actifs, 31 canaux capteurs actifs, 7 relations, 186 812 mesures et
434 exécutions agent. Les captures signalent honnêtement l'absence de trames
fraîches du publisher MQTT externe au moment du contrôle.

La révision fiabilité ajoute le centre de santé opérationnelle, le heartbeat
subscriber, l’idempotence PostgreSQL, la rétention par lots et la validation
de 39 tests backend. La capture `assets/system-health.png` montre l’état réel
subscriber connecté / publisher silencieux.

## Régénérer le PDF

Depuis la racine du dépôt :

```bash
google-chrome \
  --headless=new \
  --no-sandbox \
  --disable-gpu \
  --allow-file-access-from-files \
  --run-all-compositor-stages-before-draw \
  --print-to-pdf=docs/Rapport_avancement_SANAD_2026-08-11.pdf \
  --print-to-pdf-no-header \
  file://$PWD/docs/rapport-avancement-2026-08-11/index.html
```

Le document est conçu pour une impression A4 paysage sans marges navigateur.
