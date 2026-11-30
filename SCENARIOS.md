# Wathiqa — 10 Scénarios d'Usage de Référence

Ces 10 scénarios traduisent les blocages réels des étudiants, chercheurs et experts LaTeX. Chaque fonctionnalité de Wathiqa doit valider au moins un de ces scénarios.

---

## S01 — Glisser et redimensionner une image à la souris (Jalon 1)
- **Profil :** Étudiant débutant rédigeant un mémoire.
- **Action :** Glisse `graphique.png` depuis son dossier vers l'éditeur, puis tire la poignée de coin directement sur l'aperçu PDF jusqu'à `75 %` de la largeur du texte.
- **Résultat attendu :** Wathiqa copie l'image dans `images/` si demandé, ajoute `\usepackage{graphicx}` au préambule s'il manque, et insère un environnement `figure[htbp]` propre avec `\includegraphics[width=0.75\textwidth]{...}`, `\centering`, `\caption{}` et `\label{fig:...}`.

## S02 — Placer deux images côte à côte avec sous-légendes (Jalon 1)
- **Profil :** Étudiant qui bloque sur `minipage` et `subcaption`.
- **Action :** Sélectionne deux images ou clique sur « Côte à côte (2 colonnes) » dans le panneau Images, saisit les deux sous-légendes et la légende globale.
- **Résultat attendu :** Code `figure` + `subfigure` (`subcaption`) propre, largeurs équilibrées (`0.48\textwidth` + `\hfill`), compilation immédiate sans débordement.

## S03 — Comprendre et corriger une erreur sans lire le `.log` (Jalon 1)
- **Profil :** Débutant bloqué par `! Missing } inserted` ou `! LaTeX Error: File 'multirow.sty' not found`.
- **Action :** Regarde le panneau Diagnostics et clique sur le bouton « Corriger » (ou copie la commande d'installation du paquet manquant).
- **Résultat attendu :** L'erreur est expliquée en langage humain (FR/EN au Jalon 1, + AR au Jalon 2) avec la ligne exacte surlignée et une correction ciblée en 1 clic.

## S04 — Aperçu quasi instantané et navigation clic PDF ↔ code (Jalon 1)
- **Profil :** Rédacteur écrivant un rapport de 15 pages.
- **Action :** Modifie une phrase dans l'éditeur ; double-clique ensuite sur un paragraphe de l'aperçu PDF.
- **Résultat attendu :** L'aperçu PDF se met à jour en `< 1 s` sous `pdflatex` (préambule précompilé `mylatexformat`) et `< 2 s` sous `lualatex`/`xelatex` (compilation de la section courante). Le clic PDF place le curseur sur la ligne correspondante via SyncTeX.

## S05 — Rédiger un document bilingue Français / Arabe sans casse RTL (Jalon 1)
- **Profil :** Enseignant ou chercheur rédigeant un support FR/AR avec chiffres et équations.
- **Action :** Écrit une section en arabe contenant l'année `2026`, un mot français `LaTeX` et une équation numérotée.
- **Résultat attendu :** L'éditeur affiche les lignes arabes de droite à gauche sans mélanger les accolades ; `latexmk -lualatex` produit un PDF où le titre est aligné à droite, `2026` reste `2026` et l'équation reste de gauche à droite.

## S06 — Basculer Code ↔ Visuel sur un rapport expert sans rien abîmer (Jalon 2)
- **Profil :** Expert LaTeX ayant un préambule riche (`\definecolor`, `tcolorbox`, macros perso `\newcommand`, page de garde TikZ).
- **Action :** Ouvre son rapport dans Wathiqa, passe en Mode Visuel pour relire et corriger deux paragraphes en gras, repasse en Mode Code et sauvegarde.
- **Résultat attendu :** Les macros inconnues et la page de garde TikZ apparaissent comme des blocs gris intouchables en Mode Visuel. Seuls les deux paragraphes modifiés changent ; tout le reste du fichier est conservé octet par octet.

## S07 — Changer de charte graphique ou passer en Noir & Blanc en 1 clic (Jalon 2)
- **Profil :** Étudiant en finance/banque préparant une version couleur écran et une version impression N&B de son rapport de stage.
- **Action :** Ouvre le Studio de Thèmes, choisit une police système, règle les marges à `2.5 cm`, définit sa palette (ex. Bleu Marine + Or) puis bascule le profil sur « Impression N&B ».
- **Résultat attendu :** `.wathiqa/theme.json` transpile un `wathiqa-theme.tex` propre (`geometry`, `fontspec`, `xcolor`, `fancyhdr`, `tcolorbox`) appelé par `\input{wathiqa-theme.tex}`, compatible avec TeXstudio et Overleaf.

## S08 — Coller un tableau depuis Excel et obtenir du `booktabs` propre (Jalon 2)
- **Profil :** Chercheur copiant un tableau de résultats chiffrés depuis LibreOffice Calc / Excel.
- **Action :** Colle les cellules dans l'Éditeur de Tableaux, fusionne 2 colonnes d'en-tête et aligne les nombres à droite.
- **Résultat attendu :** Génère un environnement `table` + `tabular` utilisant `\toprule`, `\midrule`, `\bottomrule` et `\multicolumn`, sans filets verticaux lourds.

## S09 — Dessiner un schéma TikZ à la souris sans débordement de marge (Jalon 3)
- **Profil :** Enseignant illustrant un cours avec un diagramme de blocs et flèches.
- **Action :** Place 4 nœuds sur la grille magnétique du Canvas TikZ, relie leurs ancres par des flèches et tape une formule `$f(x)$` dans un nœud.
- **Résultat attendu :** `.wathiqa/schema1.wfig.json` génère `figures/schema1.tex` avec uniquement les `\usetikzlibrary{arrows.meta, positioning, ...}` nécessaires, aux couleurs du thème, et vérifie en compilation `standalone` (`< 1 s`) l'absence d'`Overfull \hbox`.

## S10 — Modifier à la main un fichier généré sans perdre son travail (Jalons 2 & 3)
- **Profil :** Expert qui ouvre `figures/schema1.tex` en Mode Code pour ajouter une option TikZ pointue non gérée par le canvas.
- **Action :** Sauvegarde `figures/schema1.tex`, puis clique plus tard sur le schéma pour l'ouvrir dans le canvas visuel.
- **Résultat attendu :** Wathiqa vérifie `wathiqa-hash`, détecte la modification manuelle et affiche le choix explicite : **« Garder ma version »** (passe en code brut protégé) ou **« Revenir à la version visuelle »**. Jamais d'écrasement silencieux.
