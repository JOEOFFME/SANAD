# Rapport complet SANAD Industrie 4.0 - 17 août 2026

Ce dossier contient le rapport de référence couvrant les axes produit, métier,
architecture, données industrielles, interface, agent, sécurité, exploitation,
performance, validation et feuille de route.

- `rapport-sanad.tex` : source LaTeX principale du rapport ;
- `rapport-sanad.pdf` : compilation locale de la source LaTeX ;
- les captures sont réutilisées depuis `../rapport-avancement-2026-08-11/assets/` ;
- `../Rapport_complet_SANAD_2026-08-17.pdf` : version PDF destinée au partage.

## Régénérer le PDF

Depuis la racine du dépôt :

```bash
cd docs/rapport-complet-2026-08-17
pdflatex -interaction=nonstopmode -halt-on-error rapport-sanad.tex
pdflatex -interaction=nonstopmode -halt-on-error rapport-sanad.tex
```

La présentation commerciale reste séparée dans
`frontend/src/components/presentation/company-deck.tsx` et se consulte via
`/presentation`. Elle est conçue pour être brève, visuelle et compréhensible
par un décideur minier, sans remplacer le rapport technique détaillé.
