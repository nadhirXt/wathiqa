# Wathiqa : plan directeur produit

Wathiqa est un éditeur LaTeX et TikZ de bureau, hors ligne et open source (GPL-3.0). Il associe une édition visuelle directe façon Word et Figma à des fichiers `.tex` standards, compatibles avec TeX Live, MiKTeX, TeXstudio et Overleaf. La version web est hors périmètre pour la v1.

## 1. Principes non négociables

1. Zéro verrouillage, zéro casse : le fichier `.tex` reste la source de vérité pour le texte. Tout document créé ou modifié dans Wathiqa doit compiler sans erreur sur TeX Live, TeXstudio et Overleaf.
2. Ne jamais réécrire ce que l'éditeur ne reconnaît pas : en mode visuel, toute macro ou commande inconnue reste affichée dans un bloc brut éditable sur place, sans altération.
3. Architecture hybride propre : le texte et la mise en page standard vivent dans le fichier `.tex` unique (bascule Code et Visuel). Les objets visuels complexes (thèmes globaux, schémas TikZ, couvertures) sont stockés en JSON dans `.wathiqa/` et transpilés à sens unique vers du LaTeX propre (`wathiqa-theme.tex`, `figures/*.tex`) inclus via `\input{}`.
4. Protection des fichiers générés : chaque fichier généré porte une empreinte SHA-256 dans son en-tête. Si l'utilisateur l'a modifié à la main, Wathiqa le détecte et propose de garder la version manuelle (qui passe en code brut) ou de revenir à la version visuelle. Aucun écrasement silencieux.
5. Support multilingue LTR/RTL : gestion native du français, de l'anglais et de l'arabe (`LuaLaTeX` / `XeLaTeX`, `babel` / `polyglossia`).
6. Validation sur corpus réel : le dossier `corpus/` (20 vrais fichiers `.tex` en lecture seule) vérifie l'absence de régression à chaque évolution.

## 2. Décisions d'architecture

| # | Sujet | Décision |
|---|---|---|
| D1 | Fichier généré modifié à la main | Empreinte `wathiqa-hash` et choix explicite de l'utilisateur |
| D2 | Framework interface | React + TypeScript (écosystème canvas, grille et éditeurs riches) |
| D3 | Vitesse d'aperçu | `pdflatex` < 1 s (préambule précompilé), `lualatex`/`xelatex` < 2 s (section en cours pendant la frappe, document complet à la sauvegarde) |
| D4 | Arabe | Jalon 1 : édition RTL et compilation FR/AR. Jalon 2 : interface et messages traduits en arabe |
| D5 | Calendrier | Sortie v1.0 avant le mode Miroir RTL complet et la timeline Beamer (v1.1) |

## 3. Feuille de route par jalons

### Phase 0 : fondations
- Dépôt Git et structure monorepo.
- Corpus de 20 fichiers `.tex` réels dans `corpus/` (rapports, articles, tableaux, images, TikZ, Beamer, documents bilingues FR/AR).
- 10 scénarios d'usage concrets dans `SCENARIOS.md`.

### Jalon 1 : Wathiqa Core (v0.1)
- Application bureau Tauri 2 + React : ouvrir, éditer et enregistrer des fichiers `.tex`.
- Compilateur TeX Live (`latexmk`) à deux vitesses (D3).
- Aperçu PDF intégré (PDF.js) et SyncTeX bidirectionnel (clic PDF vers ligne de code).
- Débogueur humain : explication claire (FR/EN) des erreurs LaTeX les plus fréquentes, bouton de correction et détection de packages manquants.
- Outil Images v1 : glisser-déposer, redimensionnement calibré sur `\textwidth`, placement (`htbp`), légende et mise en page côte à côte (`subcaption`).
- Arabe v1 : affichage RTL ligne par ligne dans l'éditeur et compilation LuaLaTeX/XeLaTeX des documents FR/AR.

### Jalon 2 : Wathiqa Studio (v0.5)
- Mode Visuel sans perte : bascule Code et Visuel sur le même fichier (titres, gras/italique, listes, maths KaTeX, blocs gris pour code brut), avec garantie aller-retour 10x octet par octet sur les 20 fichiers du corpus.
- Studio de Thèmes et `tcolorbox` : polices système via `fontspec`, marges `geometry`, en-têtes `fancyhdr`, palettes `xcolor`, profils en un clic (Académique, Pro, N&B, Beamer) et gestion RTL/LTR.
- Éditeur de Tableaux : grille façon tableur générant du `tabular` + `booktabs`, fusion de cellules et copier-coller depuis Excel, Calc, Word ou CSV.
- Interface arabe : menus, panneaux et diagnostics en arabe avec interface RTL.

### Jalon 3 : Wathiqa Diagrams (v1.0)
- Studio TikZ structuré (`.wfig.json`) : canvas vectoriel SVG, grille magnétique, nœuds, flèches reliées aux ancres, synchronisation avec le thème du document et transpileur pur vers `figures/*.tex` avec résolution automatique des `\usetikzlibrary`.
- Calibrage Anti-Overfull : compilation isolée `standalone` (< 1 s) avec détection visuelle des débordements (`Overfull \hbox`).
- Templates prêts à publier (thèse, article scientifique, rapport, feuille de TD, Beamer).

### Jalon 4 : Wathiqa Motion & RTL (v1.1)
- Mode Miroir RTL automatique pour les diagrammes TikZ.
- Timeline visuelle pour les animations Beamer (`\onslide<n->`).
- Packaging multi-plateforme et distribution publique GPL-3.0.

## 4. Règles de développement

- Travailler une tâche de `TACHES.md` à la fois.
- Chaque tâche livrée inclut ses tests automatiques (unitaires, Golden Files ou aller-retour sur `corpus/`).
- Le dossier `corpus/` reste strictement en lecture seule : les tests de compilation tournent sur des copies temporaires dans `/tmp`.
- Valider les critères de sortie de chaque jalon avant de passer au suivant.
