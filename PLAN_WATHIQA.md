# Wathiqa — Plan Directeur Produit

**Nom du projet :** Wathiqa (*Visual LaTeX & TikZ Studio*)
**Positionnement :** Éditeur LaTeX de bureau moderne, hors-ligne et open source (GPL-3.0), combinant la fluidité visuelle de Word/Figma avec des fichiers `.tex` 100 % standards et compatibles TeX Live.
**Mode de développement :** Piloté par agents IA sous supervision du créateur (Chef de produit + Expert LaTeX + Testeur).
**Confidentialité :** Dépôt Git strictement local et privé jusqu'à validation pour publication GitHub.
**Hors plan :** version web (bien plus tard).

---

## 1. Principes non négociables

1. **Zéro verrouillage, zéro casse :** le fichier `.tex` reste la source de vérité pour le texte. Tout document créé ou modifié par Wathiqa doit compiler sans erreur sur TeX Live, TeXstudio et Overleaf.
2. **Ne jamais réécrire ce qu'on ne comprend pas :** en mode visuel, toute macro ou commande inconnue s'affiche comme un bloc brut éditable sur place, sans jamais être altérée.
3. **Architecture hybride propre :**
   - Texte & mise en page standard : document unique `.tex` (CodeMirror 6, bascule Code ↔ Visuel).
   - Objets visuels complexes (thèmes globaux, schémas TikZ, animations Beamer) : état structuré JSON dans `.wathiqa/`, transpilé à sens unique vers du LaTeX propre (`wathiqa-theme.tex`, `figures/*.tex`) inclus par `\input{}`.
4. **Protection des fichiers générés :** chaque fichier généré porte une empreinte (hash) dans son en-tête. Si l'utilisateur l'a modifié à la main, Wathiqa le détecte et demande : « Garder ma version » (l'objet devient du code brut) ou « Revenir à la version visuelle ». Jamais d'écrasement silencieux.
5. **Excellence multilingue (LTR/RTL) :** prise en charge native et propre du français, de l'anglais et de l'arabe (`LuaLaTeX` / `XeLaTeX`, `babel` / `polyglossia`).
6. **Preuve par le corpus :** le dossier `corpus/` (20 vrais fichiers `.tex`) sert de garde-fou automatique contre toute régression.

---

## 2. Décisions validées (interview du 30/11/2026)

| # | Sujet | Décision |
|---|---|---|
| D1 | Fichier généré modifié à la main | Empreinte + choix de l'utilisateur (principe 4) |
| D2 | Framework interface | **React** (meilleure maîtrise par les agents IA, écosystème canvas/grille) |
| D3 | Vitesse d'aperçu | pdflatex < 1 s (préambule précompilé) · lua/xelatex < 2 s (compilation de la section en cours, document complet à la sauvegarde) |
| D4 | Arabe | Jalon 1 : édition RTL + compilation des documents arabes · Jalon 2 : interface et messages en arabe |
| D5 | Calendrier | v1.0 à 14 mois sans Miroir RTL ni Timeline Beamer → déplacés en v1.1 (mois 15–18) |

---

## 3. Feuille de route par jalons

### Phase 0 — Préparation (Semaine 1–2)
- Initialiser le dépôt Git local et la structure monorepo.
- Constituer `corpus/` avec 20 fichiers `.tex` réels (rapports, articles, tableaux, images, TikZ, Beamer, documents bilingues FR/AR).
- Rédiger 10 scénarios d'usage concrets dans `SCENARIOS.md` (ex. : « placer 2 images côte à côte avec légende », « basculer un rapport en thème impression N&B »).

### Jalon 1 — Wathiqa Core (`v0.1` · Objectif : 2 à 3 mois)
- Application bureau **Tauri 2 + React** : ouvrir, éditer et sauvegarder des fichiers `.tex`.
- Compilateur TeX Live (`latexmk`) à deux vitesses (D3).
- Aperçu PDF intégré (**PDF.js**) + **SyncTeX** bidirectionnel (clic PDF ↔ ligne code).
- **Débogueur humain :** traduction claire (FR/EN) des 15–20 erreurs LaTeX les plus fréquentes + bouton « Corriger » + détection de packages manquants.
- **Outil Images v1 :** glisser-déposer, redimensionnement calibré sur `\textwidth`, placement (`htbp`), légende et mise en page côte à côte (`subcaption`).
- **Arabe v1 :** affichage RTL correct ligne par ligne dans l'éditeur, compilation LuaLaTeX/XeLaTeX des documents FR/AR.
- **Critère de sortie :** les 20 fichiers du corpus compilent tous ; aperçu < 1 s (pdflatex) et < 2 s (LuaLaTeX) sur un document de 10 pages ; le créateur utilise Wathiqa pour ses propres documents.

### Jalon 2 — Wathiqa Studio (`v0.5` · Mois 4 à 8)
- **Mode Visuel sans perte :** bascule Code ↔ Visuel sur le même fichier (titres, gras/italique, listes, maths KaTeX, blocs gris pour code brut).
- **Studio de Thèmes & `tcolorbox` :** Design Tokens visuels (polices système via `fontspec`, marges `geometry`, en-têtes `fancyhdr`, palettes `xcolor`, styles `tcolorbox`), profils en 1 clic (Académique, Pro, N&B, Beamer) et gestion automatique RTL/LTR.
- **Éditeur de Tableaux :** grille façon Excel générant du `tabular` + `booktabs`, fusion de cellules et copier-coller depuis Excel/Word/CSV.
- **Interface arabe :** menus, panneaux et messages d'erreur en arabe (interface RTL).
- **Critère de sortie :** sur les 20 fichiers du corpus, `ouvrir → basculer 10 fois Code/Visuel → enregistrer` produit un fichier strictement identique octet par octet.

### Jalon 3 — Wathiqa Diagrams (`v1.0` · Mois 9 à 14)
- **Studio TikZ structuré (`.wfig.json`) :** canvas vectoriel SVG, grille magnétique, nœuds, flèches reliées aux ancres, synchronisation avec le thème du document, transpileur pur vers `figures/*.tex` avec résolution automatique des `\usetikzlibrary`. (Étudier TikZ Editor de tikz.dev, licence MIT.)
- **Calibrage Anti-Overfull :** compilation isolée `standalone` (< 1 s) avec détection visuelle des débordements (`Overfull \hbox`).
- **Templates prêts à publier** (thèse, article IEEE/ACM, rapport pro, feuille de TD, Beamer).

### Jalon 4 — Wathiqa Motion & RTL (`v1.1` · Mois 15 à 18)
- **Mode Miroir RTL** pour les diagrammes.
- **Timeline visuelle Beamer** (`\onslide<n->`).
- Bêta fermée, puis sortie GitHub (GPL-3.0) quand le créateur juge le programme fini.

---

## 4. Règles strictes pour les agents IA

- Travailler **une seule tâche de `TACHES.md` à la fois**.
- Ne jamais passer au jalon suivant tant que le critère de validation du jalon courant n'est pas au vert.
- Chaque tâche livrée doit inclure ses **tests automatiques** (unitaires, Golden Files ou test d'aller-retour sur `corpus/`).
- Ne jamais modifier un fichier de `corpus/` : le dossier est en lecture seule (les tests s'exécutent sur des copies temporaires).
- Faire un commit Git local après chaque tâche validée (bouton « annuler » du créateur).
