# Modules transpileurs (`packages/transpilers`)

Ce paquet contient uniquement des fonctions TypeScript pures, sans dépendance React, DOM ou Tauri. Chaque transpileur convertit un état structuré en code LaTeX lisible et vérifié contre `__golden__/`.

- `hash/` : en-tête et vérification d'intégrité `wathiqa-hash`.
- `images/` : génération `figure`, `\includegraphics`, `wrapfigure`, `subcaption` et placement libre `eso-pic`.
- `theme/` : `theme.json` vers `wathiqa-theme.tex` (typographie, titres, TDM, cadres, boîtes `tcolorbox`).
- `tables/` : grille vers `tabular`, `booktabs` et `multirow`.
- `tikz/` : `*.wfig.json` vers `tikzpicture`, résolution `\usetikzlibrary` et calibrage Anti-Overfull.
- `pages/` : pages de garde et pages libres visuelles (`wathiqa-page-cover.tex`).
- `docx/`, `bib/`, `algorithms/`, `glossary/`, `pdfa/`, `packages/`, `templates/` : import/export Word, bibliographie, algorithmes, glossaire, PDF/A-2b, résolution automatique de paquets et modèles prêts à publier.
