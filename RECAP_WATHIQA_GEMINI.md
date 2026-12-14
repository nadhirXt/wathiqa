# Wathiqa — Récapitulatif Complet du Projet (Contexte prêt pour Gemini Web)

> **Usage :** Ce fichier résume la vision, l'architecture technique, l'état d'avancement réel, les éléments différenciants sur le marché et la feuille de route de **Wathiqa**, afin de pouvoir être chargé directement dans Gemini Web.

---

## 1. Vision Produit

**Wathiqa** est une application bureau open-source (**GPL-3.0**, 100 % hors ligne) qui combine :
- **La fluidité visuelle de Microsoft Word / Figma / Canva** : écriture directe sur feuille A4/Letter avec zéro code LaTeX visible, placement libre sur grille en cm, studio visuel TikZ et page de garde visuelle.
- **La rigueur typographique et structurelle de LaTeX (`LuaLaTeX` / `pdfLaTeX` / `XeLaTeX`)** : fichiers `.tex` propres et portables (compatibles Overleaf / jurys / revues), séparation stricte contenu (`document.tex`) / présentation (`.wathiqa/wathiqa-theme.tex`), table des matières et numérotation automatiques, support bilingue **FR / EN / AR (RTL/LTR natif)**.

---

## 2. Stack Technique & Architecture

| Couche | Technologies |
|---|---|
| **Desktop / Backend** | **Tauri 2 (Rust)** — lecture/écriture atomique UTF-8 (`LF`/`CRLF`), runner `latexmk` + repli natif multi-passes (`TeX Live` & `MiKTeX`), compilation accélérée `< 1 s` (`mylatexformat` + compilation isolée `standalone`), SyncTeX bidirectionnel, débogueur `.log` humain FR/EN/AR |
| **Frontend / Éditeur** | **React + TypeScript + Vite** — éditeur visuel **TipTap / ProseMirror** (page Word A4/Letter), éditeur code **CodeMirror 6** (fenêtre/tiroir détachable synchronisé en temps réel), rendu maths **KaTeX**, aperçu **PDF.js** à la demande (`F7`) |
| **Moteur de Transpilation Pur** | `packages/transpilers/` — transpileurs déterministes (testés par Golden Files + `pdflatex`/`lualatex`) : Thèmes (`theme.json` → `wathiqa-theme.tex`), Images 4 modes, Tableaux `booktabs`, Pages visuelles, Composants académiques, **TikZ Pro**, **Résolveur automatique de paquets**, **Templates prêts à publier** |
| **Garde-fou Qualité** | Corpus verrouillé en lecture seule de **20 fichiers `.tex`** (`corpus/`, vérifiés par SHA-256 via `scripts/verify_corpus.py`), aller-retour sans perte 10× octet par octet, empreintes `wathiqa-hash` pour ne jamais écraser le code modifié à la main |

---

## 3. Ce qui est Déjà Construit et Vérifié

### A. Expérience Word Pure sur LaTeX (`Phases 0 → 2.5`)
- **Canvas A4/Letter unique** sans aucun code LaTeX affiché sur la page, barre latérale rétractable (`Fichiers` · `Plan LaTeX` · `Thème live`), fenêtre `</> Code LaTeX` optionnelle (split ou flottante avec onglets `document.tex` + `wathiqa-theme.tex`), aperçu/export PDF sur demande (`F7`).
- **Ruban Word 4 onglets** (`Accueil`, `Insertion`, `Mise en page`, `Références`) + **Grille de page A4 en cm (`0.5 / 1 cm`, ON/OFF)** avec guides de marges.
- **Bilingue FR/EN/AR natif** : détection automatique de l'arabe, bascule `LuaLaTeX` + `babel` (`bidi=basic`, `onchar=ids fonts`), chiffres `123 | ١٢٣`, interface complète traduite en FR/EN/AR (mode RTL).
- **Inclusion automatique des paquets (`autoPackageResolver.ts`)** : détecte et injecte silencieusement les `\usepackage{...}` et `\usetikzlibrary{...}` manquants (maths, tableaux, images, `tcolorbox`, `listings`, `tikz`, `eso-pic`, `siunitx`, `mhchem`, `algorithm2e`, `hyperref` toujours en dernier) sans doublons ni conflits (`beamer`, `wathiqa-theme.tex`).
- **Design System « Encre & Papier »** : chrome graphite neutre, accent bleu encre `#3B6FD9`, feuille A4 blanche comme seul élément lumineux, touches clavier keycaps (`F7`).

### B. Placement Libre Façon Word sur Grille A4
- **Images interactives (4 modes)** :
  1. Fixe ici (`[H]`, G/C/D)
  2. Habillage texte (`wrapfigure` gauche/droite)
  3. Côte à côte 2 ou 3 colonnes (`subcaption`)
  4. **Position libre exacte `(X, Y cm)` sur toute la feuille A4** : glisser-déposer direct avec aimant sur la grille `0.5/1 cm` (`Alt` libre), poignée de redimensionnement, choix **Devant / Derrière le texte** → export LaTeX 1:1 en 1 passe via `eso-pic` (`\AddToShipoutPictureFG*` / `\AddToShipoutPictureBG*`).
- **Décorations TikZ libres** : même déplacement libre `(X, Y cm)` + Devant/Derrière + redimensionnement sur la feuille A4, rendu SVG vectoriel direct sur la page Word (zéro code visible), rééditable en 1 clic dans l'Atelier.

### C. Studio TikZ Pro (Niveau Figma / Canva → LaTeX 100 % pur) (`T3.1 → T3.5`)
- **Canvas vectoriel SVG interactif** : **14 formes** (Arrondi, Rectangle, Cercle, Ellipse, Losange, **Hexagone**, **Étoile**, **Ruban fléché**, **Biseauté**, **Bannière**, Cylindre, Nuage, Ligne/Barre, Texte/KaTeX), **poignées directes de redimensionnement (`E`, `S`, `SE`)** et **poignée de rotation circulaire (`15°`, `Alt` libre)**, ancres magnétiques, groupes `fit`, barre d'actions Figma (`Annuler/Rétablir`, `Avant/Arrière-plan`, `Aligner G/C/D/V`, `Dupliquer`).
- **Inspecteur Pro à 3 onglets** :
  - **Style** : dégradés (vertical / horizontal / radial), opacité, rayon d'arrondi (`mm`), double bordure, ombre portée, rotation (`°`).
  - **Typo** : **vraies polices système (`\fontspec` sous LuaLaTeX)**, taille LaTeX (`tiny` → `huge`), Gras, Italique, Majuscules, alignement, jetons `+ {NUM}` et `+ {TITRE}`.
  - **Document** : bibliothèque personnelle persistante (`localStorage`) + 5 modèles TD + **assignation directe aux 7 niveaux de titres** (`\part`, `\chapter`, `\section`, `\subsection`, `\subsubsection`, `\paragraph`, `\subparagraph`) + **décoration TikZ des numérotations** (listes `enumerate`, numéros de page, badges d'exercices `\wathiqaExercice`).
- **Barre contextuelle sur les titres dans la page Word** : au clic sur n'importe quel titre (`\part` → `\subparagraph`), changement de niveau, police système, couleur, bouton **Décorer ce niveau en TikZ**, et **aperçu SVG live de ton design TikZ** pendant la frappe.
- **Compilation isolée `standalone` (< 1 s) & Calibrage Anti-Overfull (`T3.3`)** : mesure réelle de la boîte TeX en `~360 ms`, alerte visuelle sur le canvas si `Overfull \hbox` et calibrage d'échelle en 1 clic.
- **5 Templates prêts à publier (`T3.4`)** : Thèse/Mémoire, Article 2 colonnes, Rapport institutionnel, Feuille de TD/Examen (`tcolorbox`), Présentation Beamer 16:9 — tous vérifiés sur `pdflatex` avec `0` erreur et `0` `Overfull \hbox`.
- **Atelier Page de Garde Visuelle** : canvas libre dédié aux couvertures (PFE, mémoire, rapport, logos, cadres) compilé via `.wathiqa/wathiqa-page-cover.tex`.

---

## 4. Positionnement Marché — Ce qui est Vraiment Nouveau

Les concurrents couvrent seulement des morceaux séparés :
- **LyX / TeXmacs** : écriture visuelle bureau, mais UI datée, aucun studio TikZ ni grille de placement libre.
- **Overleaf Visual Editor** : édition riche basique en cloud payant/limité, sans studio TikZ ni customisation graphique libre.
- **Mathcha / TikZiT** : dessin TikZ isolé (copier-coller manuel, pas lié à `titlesec` / `fancyhdr` / `eso-pic`).
- **Typst / TyX** : moderne et rapide, mais incompatible avec les universités/revues qui exigent du `.tex`.

**L'innovation unique de Wathiqa :**
1. **Dessin visuel TikZ Pro → Styles automatiques des 7 niveaux de titres (`\part` → `\subparagraph`)** avec `{NUM}`/`{TITRE}`, polices système `\fontspec` et table des matières conservée.
2. **Placement libre façon Word sur grille A4 (`eso-pic` Devant/Derrière)** pour images et décorations TikZ dans un vrai document `.tex`.
3. **Résolution automatique des paquets sans conflit + Anti-Overfull `< 1 s` + Bilingue FR/EN/AR natif 100 % hors ligne.**

---

## 5. Feuille de Route Restante (`TACHES.md`)

| Tâche | Statut | Objectif |
|---|---|---|
| **T0.1 – T3.5** | ✅ Terminé | Core, Studio Word, Bilingue AR/FR, TikZ Pro 14 formes, Anti-Overfull `< 1 s`, 5 Templates, 7 niveaux de titres + Numérotation TikZ |
| **T3.6** | ⬜ Prochaine | **Table des matières décorée en TikZ** (en-tête TikZ + lignes par niveau via `titletoc`/TikZ : pastilles, points de conduite, badges de page) |
| **T3.7** | ⬜ À faire | **Cadres de page, En-têtes/Pieds & Boîtes Théorèmes/Exercices TikZ** (`eso-pic` + `fancyhdr` + `tcolorbox` overlay) |
| **T3.8** | ⬜ À faire | **Stabilisation multi-plateforme `v1.0`** (installateurs `.deb`/`.AppImage`, `.msi`, `.dmg` hors ligne) |
| **T4.1** | ⬜ À faire | **Mode Miroir RTL automatique pour schémas TikZ** (documents arabes) |
| **T4.2** | ⬜ À faire | **Timeline visuelle d'animations Beamer** (`\onslide<n->`, `\only<n>`) |
| **T4.3** | ⬜ À faire | **Revue finale GPL-3.0, documentation illustrée et publication GitHub** |

---

## 6. Commande de Lancement Local

```bash
cd "/home/nadhir/Desktop/LaTeX progrm/wathiqa" && ./scripts/dev.sh
```
