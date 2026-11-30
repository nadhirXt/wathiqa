# Modules Transpileurs (`packages/transpilers`)

Règle stricte : **fonctions TypeScript pures uniquement** (zéro dépendance React, DOM ou Tauri).
Chaque transpileur transforme un état structuré en code LaTeX propre, lisible par un humain et testé contre `__golden__/`.

- `hash/` : en-tête et vérification d'intégrité `wathiqa-hash` (Principe 4).
- `images/` : génération `figure`, `\includegraphics`, `subcaption` (Jalon 1).
- `theme/` : `theme.json` -> `wathiqa-theme.tex` (Jalon 2).
- `tables/` : grille -> `tabular` + `booktabs` + `multirow` (Jalon 2).
- `tikz/` : `*.wfig.json` -> `tikzpicture` + résolution `\usetikzlibrary` (Jalon 3).
