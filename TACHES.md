# Wathiqa : suivi des tâches

Règles de travail sur ce dépôt :

1. Traiter une tâche à la fois, dans l'ordre des jalons.
2. Vérifier que les tests automatiques passent (`npm test` et `cargo test`) avant de valider une tâche.
3. Ne jamais modifier un fichier existant dans `corpus/` (`python3 scripts/verify_corpus.py` doit rester au vert).
4. Enregistrer un commit Git propre après chaque étape validée.

## Phase 0 : fondations et garde-fous

- [x] T0.1 : Structure monorepo, configuration de base et module pur `wathiqa-hash` avec tests unitaires.
- [x] T0.2 : Rédaction des 10 scénarios d'usage (`SCENARIOS.md`) et du suivi des tâches (`TACHES.md`).
- [x] T0.3 : Constitution et verrouillage SHA-256 du corpus de 20 fichiers `.tex` (`corpus/` + `scripts/verify_corpus.py`).
- [x] T0.4 : Initialisation du dépôt Git et premier commit de fin de Phase 0.

## Jalon 1 : Wathiqa Core (v0.1)

- [x] T1.1 : Squelette Tauri 2 + React + Vite et lecture/écriture atomique UTF-8 (`LF`/`CRLF`).
- [x] T1.2 : Éditeur CodeMirror 6 (coloration LaTeX, pliage, recherche/remplacement et RTL par ligne).
- [x] T1.3 : Runner `latexmk` Rust avec annulation de jobs et détection `% !TEX program`.
- [x] T1.4 : Aperçu PDF intégré (PDF.js) sans clignotement, conservation du zoom et du défilement.
- [x] T1.5 : Compilation à deux vitesses (`mylatexformat` < 1 s en `pdflatex`, section courante < 2 s en `lualatex`/`xelatex`).
- [x] T1.6 : Pont SyncTeX bidirectionnel (clic PDF vers ligne de code et inversement).
- [x] T1.7 : Débogueur humain FR/EN des 20 erreurs LaTeX les plus fréquentes avec correctifs en un clic.
- [x] T1.8 : Transpileur pur et panneau Images v1 (`figure`, `\includegraphics`, `subcaption`) validés par Golden Files.

## Jalon 2 : Wathiqa Studio (v0.5)

- [x] T2.1 : Parseur incrémental Lezer LaTeX avec garantie zéro perte et offsets exacts.
- [x] T2.2 : Mode Visuel par décorations CodeMirror 6 et blocs bruts gris (aller-retour 10x identique sur les 20 fichiers de `corpus/`).
- [x] T2.3 : Transpileur `theme.json` vers `wathiqa-theme.tex` avec protection `wathiqa-hash`.
- [x] T2.4 : Studio de Thèmes UI, polices système et profils rapides (Académique, Corporate, Impression N&B, Beamer).
- [x] T2.5 : Transpileur et éditeur visuel de tableaux (`tabular`, `booktabs`, `multirow`, collage Excel/Calc/CSV/Word).
- [x] T2.6 : Interface complète et débogueur traduits en arabe avec inversion RTL des panneaux.

## Jalon 2.5 : Wathiqa Writer Pro (v0.7)

- [x] T2.7 : Thème document live intégré dans la barre latérale, brouillons et aperçu isolé de `corpus/`.
- [x] T2.8 : Détection multi-OS TeX Live & MiKTeX, repli natif multi-passes sans `latexmk`/Perl, installation de packages et indexation locale `.sty`/`.cls`.
- [x] T2.9 : Autocomplétion et IntelliSense LaTeX (CodeMirror `\` et menus visuels `/` et `\`).
- [x] T2.10 : Mode Visuel Word fluide (TipTap/ProseMirror), vues d'espace de travail et plan LaTeX auto-numéroté.
- [x] T2.11 : Ruban Word à 4 onglets (Accueil, Insertion, Mise en page, Références), polices/couleurs, chapitres dynamiques et blocs intelligents.
- [x] T2.12 : Détection bilingue FR/EN/AR et rédaction bidirectionnelle fluide (`LuaLaTeX` + `babel` `onchar=ids fonts`).

## Jalon 3 : Wathiqa Diagrams (v1.0)

- [x] T3.1 : Schéma `.wfig.json`, transpileur TikZ pur et résolution minimale des `\usetikzlibrary`.
- [x] T3.2 : Canvas vectoriel SVG TikZ (grille magnétique, 14 formes, ancres, flèches, maths KaTeX).
- [x] T3.3 : Compilation isolée `standalone` (< 1 s) et calibrage Anti-Overfull (`Overfull \hbox`).
- [x] T3.4 : Bibliothèque de templates prêts à publier (thèse, article 2 colonnes, rapport, TD/examen, Beamer).
- [x] T3.5 : Décoration TikZ des 7 niveaux de titres (`\part` à `\subparagraph`) et numérotations personnalisées.
- [x] T3.6 : Table des matières décorée en TikZ (en-tête et lignes stylées par niveau via `titletoc`).
- [x] T3.7 : Cadres de page, filigranes (`eso-pic`), en-têtes/pieds (`fancyhdr`) et boîtes `tcolorbox` pour théorèmes et exercices.

## Jalon 3.5 : adoption et zéro-friction

- [x] T3.9 : Import et export `.docx` (titres, listes, tableaux, images, notes de bas de page).
- [x] T3.10 : Gestionnaire de bibliographie visuel (`.bib`, DOI/ISBN, Zotero, styles APA/IEEE/ISO 690).
- [x] T3.11 : Éditeur d'équations visuel hors ligne (`MathLive`) et catalogue de symboles mathématiques.
- [x] T3.12 : Correcteur orthographique hors ligne (`Hunspell` FR/EN/AR) et export académique `PDF/A-2b`.
- [x] T3.13 : Découverte multi-OS et script de préparation optionnel pour TinyTeX autonome (`scripts/prepare_tinytex.py`).
- [ ] T3.8 : Stabilisation multi-plateforme (Linux, Windows, macOS) et publication des installateurs `v1.0`.

## Jalon 4 : Wathiqa Motion & RTL (v1.1)

- [ ] T4.1 : Mode Miroir RTL automatique pour les schémas TikZ dans les documents arabes.
- [ ] T4.2 : Timeline visuelle d'animations Beamer (`\onslide<n->`, `\only<n>`).
- [ ] T4.3 : Documentation illustrée complète et guide utilisateur FR/EN/AR.
