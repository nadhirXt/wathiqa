# Wathiqa : architecture technique

## 1. Stack technique

| Couche | Technologie | Rôle |
|---|---|---|
| Conteneur bureau | Tauri 2 (Rust) | Fenêtre native légère, accès disque atomique, orchestration TeX Live / MiKTeX, SyncTeX, parseur de logs. |
| Frontend UI | TypeScript, React, Vite, Zustand | Interface modulaire, découplée du backend desktop. |
| Éditeur visuel | TipTap / ProseMirror | Édition directe sur feuille A4/Letter avec synchronisation bidirectionnelle vers le `.tex`. |
| Éditeur de code | CodeMirror 6 + Lezer (grammaire LaTeX) | Édition code avec coloration, autocomplétion, pliage et direction par ligne (RTL/LTR). |
| Aperçu PDF | PDF.js | Rendu multi-pages sans clignotement, surlignage SyncTeX, conservation du zoom et du défilement. |
| Mathématiques | MathLive + KaTeX | Composition visuelle d'équations hors ligne et prévisualisation instantanée. |
| Compilation | TeX Live / MiKTeX (`latexmk` + repli natif) | Support `pdflatex`, `xelatex` et `lualatex`, avec repli multi-passes sans Perl. |

## 2. Compilation à deux vitesses

| Moteur | Pendant la frappe | À la sauvegarde | Objectif |
|---|---|---|---|
| `pdflatex` | Document complet avec préambule précompilé (`mylatexformat`) | Document complet | < 1 s |
| `lualatex` / `xelatex` | Section en cours uniquement (les polices `fontspec` ne tiennent pas dans un format précompilé) | Document complet | < 2 s |

Toute compilation en cours est annulée dès qu'une nouvelle modification arrive.

## 3. Séparation des données dans un projet utilisateur

Un projet LaTeX ouvert dans Wathiqa reste un projet standard :

```text
projet-utilisateur/
├── main.tex                  # Document principal (ex. % !TEX program = lualatex)
├── wathiqa-theme.tex         # Généré automatiquement (polices, marges, couleurs, tcolorbox, libs TikZ)
├── figures/
│   └── schema1.tex           # Code TikZ pur généré automatiquement, appelé via \input{figures/schema1.tex}
└── .wathiqa/                 # Optionnel et ignoré par TeX Live (métadonnées visuelles uniquement)
    ├── theme.json            # Design tokens du document
    ├── schema1.wfig.json     # Scène vectorielle éditable à la souris
    └── cache/                # Formats précompilés (.fmt) et aperçus standalone (.pdf/.svg)
```

## 4. Protection des fichiers générés

Chaque fichier généré commence par un en-tête contenant son empreinte :

```latex
% Généré par Wathiqa - source : .wathiqa/schema1.wfig.json
% wathiqa-hash: sha256:3f9a...
```

À l'ouverture dans le canvas ou le Studio de Thèmes :

1. Wathiqa recalcule l'empreinte du contenu sous l'en-tête.
2. Si elle correspond, l'édition visuelle normale s'ouvre.
3. Si elle diffère, une boîte de dialogue propose de garder la version manuelle (l'objet passe en code brut protégé) ou de revenir à la version visuelle générée depuis le JSON.

Aucun fichier généré n'est écrasé sans cette vérification.
