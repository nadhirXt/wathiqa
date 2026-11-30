# Wathiqa — Architecture Technique

## 1. Stack technique

| Couche | Technologie | Rôle |
|---|---|---|
| Conteneur Bureau | **Tauri 2 (Rust)** | Fenêtre native légère (~10 Mo), accès disque, gestion de processus TeX Live, SyncTeX, parseur de logs. |
| Frontend UI | **TypeScript + React + Vite** | Interface modulaire, réutilisable plus tard pour une éventuelle version web. |
| Éditeur de texte | **CodeMirror 6 + Lezer (grammaire LaTeX)** | Document unique supportant le Mode Code et le Mode Visuel par décorations sans réécriture du texte. Direction de texte par ligne (RTL/LTR). |
| Aperçu PDF | **PDF.js** | Rendu haute fidélité, surlignage SyncTeX, poignées de redimensionnement pour les images. |
| Mathématiques live | **KaTeX** | Prévisualisation instantanée des équations en mode visuel et sur le canvas TikZ. |
| Compilation | **TeX Live local (`latexmk`)** | Support `pdflatex`, `xelatex`, `lualatex`. |

---

## 2. Compilation à deux vitesses

| Moteur | Pendant la frappe | À la sauvegarde | Objectif |
|---|---|---|---|
| `pdflatex` | Document complet avec préambule précompilé (`mylatexformat`) | Document complet | < 1 s |
| `lualatex` / `xelatex` | Section en cours uniquement (les polices `fontspec` ne peuvent pas être mises dans un format précompilé) | Document complet | < 2 s |

Toute compilation en cours est annulée dès qu'une nouvelle frappe arrive.

---

## 3. Séparation des données dans un projet utilisateur

Un projet LaTeX ouvert dans Wathiqa reste 100 % standard :

```text
projet-utilisateur/
├── main.tex                  # Document principal (commentaires standards : % !TEX program = lualatex)
├── wathiqa-theme.tex         # Généré automatiquement (polices, marges, couleurs, tcolorbox, libs TikZ)
├── figures/
│   └── schema1.tex           # Code TikZ pur généré automatiquement, appelé via \input{figures/schema1.tex}
└── .wathiqa/                 # Optionnel / ignoré par TeX Live (métadonnées visuelles uniquement)
    ├── theme.json            # Design tokens du document
    ├── schema1.wfig.json     # Scène vectorielle éditable à la souris
    └── cache/                # Formats précompilés (.fmt) et previews standalone (.pdf/.svg)
```

---

## 4. Protection des fichiers générés

Chaque fichier généré commence par un en-tête :

```latex
% Généré par Wathiqa — source : .wathiqa/schema1.wfig.json
% wathiqa-hash: sha256:3f9a…   (empreinte du contenu sous cet en-tête)
```

À l'ouverture dans le canvas ou le Studio de Thèmes :
1. Wathiqa recalcule l'empreinte du contenu.
2. Identique → édition visuelle normale.
3. Différente → dialogue : **« Garder ma version »** (l'objet devient du code brut, plus éditable visuellement) ou **« Revenir à la version visuelle »** (le fichier est régénéré depuis le JSON).

Un fichier généré n'est jamais écrasé sans cette vérification.
