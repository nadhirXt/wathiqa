# Wathiqa — Liste des Tâches Agents IA (`TACHES.md`)

> **Règles d'exécution (non négociables) :**
> 1. Travailler **une seule tâche `[ ]` à la fois**, dans l'ordre.
> 2. Toute tâche terminée doit avoir ses **tests automatiques au vert** (`npm test` / `cargo test`).
> 3. **Interdiction absolue** de modifier un fichier existant dans `corpus/` (`python3 scripts/verify_corpus.py` doit passer).
> 4. Créer **un commit Git local** à la fin de chaque tâche validée.
> 5. Ne jamais démarrer le jalon suivant tant que le critère de sortie du jalon courant n'est pas validé par le créateur.

---

## Phase 0 — Préparation (Fondations & Garde-fous)

- [x] **T0.1 — Structure monorepo & configuration de base**
  - *Critère :* Arborescence conforme à `ARCHITECTURE.md`, `package.json`, `tsconfig.json`, `.gitignore` et module pur `wathiqa-hash` avec tests unitaires passants.
- [x] **T0.2 — Rédaction des 10 scénarios d'usage (`SCENARIOS.md`) et du carnet de tâches (`TACHES.md`)**
  - *Critère :* 10 scénarios couvrant les Jalons 1 à 3 + découpage atomique des tâches avec critères vérifiables.
- [x] **T0.3 — Constitution et verrouillage du corpus de 20 fichiers `.tex` (`corpus/`)**
  - *Critère :* 20 fichiers `.tex` couvrant rapports, articles, maths, tableaux, images/`subcaption`, TikZ, `tcolorbox`, Beamer et bilingue FR/AR ; `corpus/manifest.json` avec empreintes SHA-256 ; script `scripts/verify_corpus.py` vérifiant l'intégrité lecture seule et la compilation sur copies temporaires `/tmp`.
- [x] **T0.4 — Initialisation du dépôt Git local privé**
  - *Critère :* `git init` local (aucun remote distant), tests unitaires et tests de corpus au vert, premier commit propre de fin de Phase 0.

**✅ Critère de sortie Phase 0 :** Dépôt Git local initialisé, 20 fichiers dans `corpus/` intacts et testés automatiquement.

---

## Jalon 1 — Wathiqa Core (`v0.1` · Objectif : 2 à 3 mois)

- [x] **T1.1 — Squelette Tauri 2 + React + Vite + lecture/écriture atomique `.tex`**
  - *Critère :* L'application bureau ouvre, affiche, modifie et sauvegarde un fichier `.tex` sans perte d'encodage UTF-8 ni de fins de ligne (`LF`/`CRLF`). Test Rust d'écriture atomique inclus.
- [x] **T1.2 — Éditeur CodeMirror 6 (Mode Code + coloration LaTeX + RTL par ligne)**
  - *Critère :* Numéros de lignes, pliage d'environnements, recherche/remplacement, et direction automatique LTR/RTL ligne par ligne sur `corpus/01-rapport-bilingue-fr-ar.tex`.
- [x] **T1.3 — Runner `latexmk` Rust avec annulation de jobs et détection `% !TEX program`**
  - *Critère :* Compile en arrière-plan (`pdflatex`, `lualatex`, `xelatex`), tue proprement le job précédent dès qu'une nouvelle compilation démarre, et compile tous les fichiers autonomes de `corpus/`.
- [x] **T1.4 — Aperçu PDF intégré (PDF.js) sans clignotement**
  - *Critère :* Affichage fluide multi-pages, conservation exacte du zoom et de la position de défilement lors du rechargement du PDF compilé.
- [x] **T1.5 — Accélération à deux vitesses (`mylatexformat` + compilation de section)**
  - *Critère :* Recompilation `< 1 s` sous `pdflatex` (format précompilé dans `.wathiqa/cache/`) et `< 2 s` sous `lualatex`/`xelatex` sur un document de 10 pages (section courante pendant la frappe, document complet à la sauvegarde).
- [x] **T1.6 — Pont SyncTeX bidirectionnel (clic PDF ↔ ligne code)**
  - *Critère :* Double-clic dans le PDF sélectionne la ligne `.tex` avec surlignage temporaire ; raccourci dans l'éditeur centre et surligne la zone correspondante du PDF.
- [x] **T1.7 — Débogueur humain FR/EN + correctifs automatiques en 1 clic**
  - *Critère :* Parseur Rust de `.log` couvrant les 20 erreurs LaTeX les plus fréquentes (accolades, maths `$`, environnement non fermé, commande inconnue, package manquant, image introuvable) avec tests unitaires sur journaux `.log` réels et bouton « Corriger ».
- [x] **T1.8 — Transpileur pur & Panneau Images v1 (`figure`, `\includegraphics`, `subcaption`)**
  - *Critère :* Glisser-déposer d'image, redimensionnement visuel calibré sur `\textwidth`, choix `htbp`, légende, étiquette et mode 2 images côte à côte (`subcaption`), validé par Golden Files dans `packages/transpilers/__golden__/`.

**🎯 Critère de sortie Jalon 1 :** Tous les documents autonomes de `corpus/` compilent, les 4 entrées multi-fichiers restent intactes octet par octet, vitesse `< 1 s` (`pdflatex`) / `< 2 s` (`lualatex`), et le créateur utilise Wathiqa sur ses propres documents.

---

## Jalon 2 — Wathiqa Studio (`v0.5` · Mois 4 à 8)

- [x] **T2.1 — Parseur incrémental Lezer LaTeX avec garantie zéro perte**
  - *Critère :* Arbre syntaxique tolérant aux macros inconnues ; chaque nœud pointe exactement sur ses offsets `[from, to]` dans le texte original.
- [x] **T2.2 — Mode Visuel par décorations CodeMirror 6 + Blocs bruts gris**
  - *Critère :* Rendu visuel des titres, gras/italique, listes, citations et équations KaTeX ; affichage en bloc gris éditable au clic pour tout code inconnu ; test d'aller-retour `ouvrir -> 10 bascules Code/Visuel -> sauvegarder` strictement identique octet par octet sur les **20 fichiers** de `corpus/`.
- [x] **T2.3 — Transpileur `theme.json` -> `wathiqa-theme.tex` + protection `wathiqa-hash`**
  - *Critère :* Génération pure et propre (`geometry`, `fontspec`, `xcolor`, `fancyhdr`, `tcolorbox`, `babel` LTR/RTL) validée par Golden Files et compilation sur TeX Live standard.
- [x] **T2.4 — Studio de Thèmes UI + Profils en 1 clic (Académique, Corporate, Impression N&B, Beamer)**
  - *Critère :* Sélecteur de polices installées sur le système, sliders de marges, palettes de couleurs et dialogue de protection si `wathiqa-theme.tex` a été modifié à la main.
- [x] **T2.5 — Transpileur & Éditeur visuel de Tableaux (`tabular` + `booktabs` + `multirow`)**
  - *Critère :* Grille interactive façon tableur, fusion de cellules, alignements et collage direct depuis Excel / LibreOffice / CSV / Word.
- [x] **T2.6 — Interface complète et débogueur traduits en Arabe (UI RTL)**
  - *Critère :* Bascule de langue de l'application `FR / EN / AR`, inversion propre des panneaux en mode RTL et traduction arabe des 20 diagnostics LaTeX.

**🎯 Critère de sortie Jalon 2 :** Test d'aller-retour 10x octet par octet vert sur les 20 fichiers de `corpus/` ; validation des scénarios S06, S07, S08 et S10.

---

## Jalon 2.5 — Wathiqa Writer Pro (`v0.7` · Thème live, TeX Live/MiKTeX, Autocomplétion & Visuel Word)

- [x] **T2.7 — Thème document live intégré dans l'espace de travail (panneau docké, brouillons & aperçu Visuel + PDF)**
  - *Critère :* Panneau Thème intégré dans la barre latérale gauche (sans modale bloquante), applicable directement sur document enregistré, brouillon non enregistré (`/tmp`) ou aperçu isolé `corpus/` (zéro écriture dans `corpus/`), variables CSS du thème appliquées en direct au Mode Visuel, auto-détection `lualatex` quand `\input{wathiqa-theme.tex}` est présent, prévention du conflit `Option clash` sur `geometry`, et persistance automatique de `.wathiqa/theme.json` + `wathiqa-theme.tex` lors d'un « Enregistrer sous… ».
- [x] **T2.8 — Moteur universel TeX Live & MiKTeX + Indexeur de tous les packages locaux**
  - *Critère :* Détection multi-OS TeX Live & MiKTeX (Linux/Windows/macOS) + chemin binaire personnalisable, repli natif multi-passes (`pdflatex`/`lualatex`/`xelatex` + `biber`/`bibtex`/`makeindex`) si `latexmk`/Perl est absent (MiKTeX), installation 1 clic des packages manquants (`tlmgr` / MiKTeX), case opt-in `-shell-escape` par projet (off par défaut) pour `minted`/`svg`/`gnuplot`, et indexation locale rapide des `.sty`/`.cls`.
- [x] **T2.9 — Autocomplétion & IntelliSense LaTeX (Mode Code `\` + hooks Mode Visuel `/` et `\`)**
  - *Critère :* Complétion `@codemirror/autocomplete` dès `\` avec snippets et descriptions FR/EN/AR, fermeture auto `{}`/`$`/`\begin{...}...\end{...}`, complétion dynamique de tous les packages/classes locaux dans `\usepackage{}`/`\documentclass{}`, suggestions contextuelles `\ref{}`/`\cite{}` (`.bib`)/`\includegraphics{}`/`\newcommand`, et module partagé pour les menus `/` et `\` du Mode Visuel.
- [x] **T2.10 — Mode Visuel Word fluide (TipTap/ProseMirror) + 3 vues + Plan LaTeX auto-numéroté**
  - *Critère :* Éditeur WYSIWYG TipTap/ProseMirror avec ruban Word fixe, 3 vues au choix (`Visuel pleine page Word` | `Visuel + PDF` | `Code + PDF`), panneau gauche à onglets (`Fichiers` · `Plan LaTeX` auto-numéroté `1.`/`1.1`/`Figures`/`Tableaux` · `Thème live`), édition directe dans la page (tableaux, images, maths KaTeX, menus `/` et `\`), et synchronisation bidirectionnelle préservant octet par octet les blocs non modifiés (`corpus/` 10x vert) avec cartes protégées pour macros/blocs complexes.
- [x] **T2.11 — Expérience Microsoft Word complète sur LaTeX (Ruban 4 onglets, Polices/Couleurs, Chapitres dynamiques, Blocs intelligents & 3 vues plein confort)**
  - *Critère :* 3 vues plein confort (`Visuel Word` pleine page par défaut | `Aperçu PDF` pleine page | `Code + PDF`, suppression de `Visuel + PDF`), ruban Word à 4 onglets (`Accueil` · `Insertion` · `Mise en page` · `Références`) avec police globale système, famille/taille/couleur/surlignage locaux (`xcolor` auto), styles dynamiques (`\part`/`\chapter` débloqués en `report`/`book` + conversion sûre vers `article`), cartes visuelles vivantes (Page de titre éditable, Table des matières, Listes figures/tableaux, Saut de page, Annexes, Bibliographie), notes/renvois/citations guidés, et garantie 10x round-trip intact sur les 20 fichiers `corpus/`.
- [x] **T2.12 — Détection automatique bilingue FR/EN/AR & Rédaction bidirectionnelle fluide (Word + LuaLaTeX `onchar=ids fonts`)**
  - *Critère :* Bascule automatique vers `lualatex` dès la présence d'écriture arabe, injection idempotente du préambule `babel` (`bidi=basic`, `onchar=ids fonts`, `[Renderer=HarfBuzz]`) pour mélanger français et arabe dans la même phrase sans balise `\ar{}` manuelle, direction `Auto | LTR | RTL` live à la frappe dans Word avec enveloppement `\begin{otherlanguage}{...}` des blocs entiers de direction opposée, sélecteurs Ruban (police arabe `Amiri`, langue auto/verrouillable `FR/AR/EN`, chiffres `123 | ١٢٣`/`maparabic`), et conservation intacte 10x sur `corpus/`.

**🎯 Critère de sortie Jalon 2.5 :** Thème live applicable immédiatement sur tout espace de travail, compilation TeX Live & MiKTeX + packages manquants vérifiés, autocomplétion active sur 100 % des packages locaux, et rédaction fluide façon Word sans perte sur les 20 fichiers de `corpus/`.

---

## Jalon 3 — Wathiqa Diagrams (`v1.0` · Mois 9 à 14)

- [x] **T3.1 — Schéma `.wfig.json` & Transpileur TikZ pur + Dependency Resolver**
  - *Critère :* Génération déterministe de `figures/*.tex` avec calcul automatique minimal des `\usetikzlibrary{...}` et en-tête `wathiqa-hash`, validée par Golden Files et compilation TeX Live.
- [x] **T3.2 — Canvas vectoriel SVG TikZ (grille magnétique, nœuds, ancres, flèches, maths KaTeX)**
  - *Critère :* Création et déplacement fluides à la souris, liaison magnétique sur ancres (`north`, `east`, etc.) et synchronisation avec les couleurs/polices de `theme.json`.
- [x] **T3.3 — Compilation isolée `standalone` (< 1 s) & Calibrage Anti-Overfull**
  - *Critère :* Détection automatique des `Overfull \hbox` / dépassements de `\textwidth` dans le `.log` et alerte visuelle directe sur le canvas avec ajustement proposé.
- [x] **T3.4 — Bibliothèque de 5 Templates prêts à publier**
  - *Critère :* Thèse/Mémoire, Article scientifique (2 colonnes), Rapport institutionnel/bancaire, Feuille de TD/Examen (`tcolorbox`), Présentation Beamer — chacun compilant sans avertissement.
- [x] **T3.5 — Décoration TikZ des 7 niveaux de titres & Numérotation personnalisée**
  - *Critère :* Support complet de `\part`, `\chapter`, `\section`, `\subsection`, `\subsubsection`, `\paragraph`, `\subparagraph` dans l'Atelier TikZ (`{NUM}` + `{TITRE}`) + décoration TikZ des numérotations (listes `enumerate`, numéros de pages, badges d'exercices/questions), compilé proprement via `wathiqa-theme.tex` sans casser la numérotation ni la TDM.
- [x] **T3.6 — Table des matières décorée en TikZ (En-tête + Lignes par niveau)**
  - *Critère :* En-tête TikZ personnalisable pour « Table des matières » + lignes stylées par niveau via `titletoc`/TikZ (pastilles de numéros, couleurs, points de conduite, badges de numéros de page), compilé sans erreur sur `pdflatex` et `lualatex`.
- [x] **T3.7 — Cadres de page, En-têtes/Pieds & Boîtes Théorèmes/Exercices TikZ**
  - *Critère :* Bordures/cadres et filigranes de page (`eso-pic` + TikZ), en-têtes/pieds de page décoratifs TikZ (`fancyhdr` + badges de page) et boîtes `tcolorbox` + overlay TikZ pour Théorèmes/Définitions/Exercices, configurables visuellement et compilant sans avertissement.

---

## Jalon 3.5 — Adoption Mondiale & Zéro-Friction (Pré-`v1.0`)

- [x] **T3.9 — Import `.docx` → `.tex` (titres, listes, tableaux, images, notes)**
  - *Critère :* 5 documents Word réels importés et compilés sans erreur, hiérarchie de titres, tableaux et figures préservés.
- [x] **T3.10 — Gestionnaire de bibliographie visuel (`.bib`, DOI/ISBN, Zotero local, APA/IEEE/ISO 690)**
  - *Critère :* Ajouter 10 références par DOI/ISBN ou import `.bib`/Zotero et les citer dans le texte sans taper de code.
- [x] **T3.11 — Éditeur d'équations visuel hors ligne (`MathLive`)**
  - *Critère :* Un débutant compose une intégrale avec fraction et matrice visuellement sans taper de syntaxe LaTeX, aller-retour `.tex` intact.
- [x] **T3.12 — Correcteur orthographique hors ligne (`Hunspell` FR/EN/AR) & Export `PDF/A`**
  - *Critère :* Soulignement et suggestions hors ligne en FR/EN/AR sans toucher aux macros LaTeX, plus export `PDF/A` conforme au dépôt académique.
- [x] **T3.13 — Distribution TinyTeX embarquée dans l'installateur (~250 Mo)**
  - *Critère :* Sur une machine vierge hors ligne, premier PDF compilé en moins de 30 secondes après installation, sans terminal ni configuration.
- [ ] **T3.8 — Stabilisation multi-plateforme (Linux, Windows, macOS) & Installateurs `v1.0` avec TinyTeX**
  - *Critère :* Installateurs `.deb`/`.AppImage`, `.msi` et `.dmg` autonomes fonctionnels hors ligne, bundle Vite optimisé et compilation partielle `\includeonly` opérationnelle sur longues thèses.

**🎯 Critère de sortie Jalon 3 / 3.5 (`v1.0`) :** Scénarios S01 à S10 + adoption zéro-friction tous validés sur de vrais documents.

---

## Jalon 4 — Wathiqa Motion, IA Optionnelle & Publication (`v1.1` · Mois 15 à 18)

- [ ] **T4.1 — Mode Miroir RTL automatique pour les schémas TikZ**
  - *Critère :* Inversion horizontale intelligente du graphe (`left <-> right`, sens des flèches de flux) lors du passage d'un document en langue principale arabe, sans casser les coordonnées relatives.
- [ ] **T4.2 — Timeline visuelle d'animations Beamer (`\onslide<n->`, `\only<n>`)**
  - *Critère :* Attribution visuelle des étapes d'apparition aux nœuds/flèches du canvas et prévisualisation pas à pas des diapositives.
- [ ] **T4.3 — Revue finale GPL-3.0, documentation utilisateur et préparation GitHub**
  - *Critère :* Vérification des en-têtes de licence GPL-3.0, guide de démarrage rapide illustré, feu vert explicite du créateur avant tout ajout d'un remote GitHub.
- [ ] **T4.4 — Connecteur IA optionnel (Ollama local + clé API BYOK, désactivé par défaut)**
  - *Critère :* 0 appel réseau tant que désactivé ; une fois activé par l'utilisateur, explication d'erreurs `.log`, croquis → TikZ et reformulation fonctionnels en local (Ollama) ou via clé API personnelle.
