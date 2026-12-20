# Wathiqa : 10 scénarios d'usage de référence

Ces 10 scénarios décrivent les blocages concrets des étudiants, chercheurs et utilisateurs réguliers de LaTeX. Chaque fonctionnalité de Wathiqa répond à au moins l'un d'eux.

## S01 : glisser et redimensionner une image à la souris

Un étudiant qui rédige son mémoire glisse `graphique.png` depuis son dossier vers l'éditeur, puis ajuste la largeur jusqu'à 75 % du texte. Wathiqa copie l'image si besoin, ajoute `\usepackage{graphicx}` s'il manque, et insère un environnement `figure[htbp]` propre avec `\includegraphics[width=0.75\textwidth]{...}`, `\centering`, `\caption{}` et `\label{fig:...}`.

## S02 : placer deux images côte à côte avec sous-légendes

Pour éviter de bricoler des `minipage`, l'utilisateur choisit le mode côte à côte (2 colonnes) dans le panneau Images et saisit ses deux sous-légendes ainsi que la légende globale. Wathiqa génère un bloc `figure` + `subfigure` (`subcaption`) avec largeurs équilibrées (`0.48\textwidth` et `\hfill`) qui compile sans débordement.

## S03 : comprendre et corriger une erreur sans lire le `.log`

Face à `! Missing } inserted` ou `! LaTeX Error: File 'multirow.sty' not found`, l'utilisateur ouvre le panneau Diagnostics. L'erreur est expliquée en langage clair (FR, EN ou AR), la ligne exacte est surlignée, et un bouton permet d'appliquer un correctif ou d'installer le paquet manquant.

## S04 : aperçu rapide et navigation clic PDF vers code

Sur un rapport de 15 pages, modifier une phrase met à jour l'aperçu en moins d'une seconde sous `pdflatex` (préambule précompilé `mylatexformat`) et en moins de deux secondes sous `lualatex`/`xelatex` (section courante). Un double-clic dans le PDF place le curseur sur la ligne correspondante grâce à SyncTeX.

## S05 : rédiger un document bilingue français / arabe sans casse RTL

Un enseignant ou étudiant rédige une section en arabe contenant l'année `2026`, un mot français `LaTeX` et une équation numérotée. L'éditeur affiche les lignes arabes de droite à gauche sans casser les accolades, et `lualatex` produit un PDF où le titre est aligné à droite tandis que `2026` et l'équation restent dans le bon sens.

## S06 : basculer entre code et visuel sur un rapport complexe sans rien abîmer

Un utilisateur expérimenté ouvre un rapport contenant `\definecolor`, `tcolorbox`, des macros `\newcommand` et une page de garde TikZ. Il passe en mode visuel pour corriger deux paragraphes, puis repasse en code et enregistre. Les macros inconnues et la couverture restent protégées dans des blocs bruts gris, et le reste du fichier ne change pas d'un octet.

## S07 : changer de charte graphique ou passer en noir et blanc

Pour préparer une version couleur écran et une version impression noir et blanc d'un rapport de stage, l'utilisateur ouvre le Studio de Thèmes, choisit une police système, règle ses marges à `2.5 cm`, définit sa palette puis bascule sur le profil Impression N&B. `.wathiqa/theme.json` génère un `wathiqa-theme.tex` propre appelé par `\input{wathiqa-theme.tex}`, compatible avec TeXstudio et Overleaf.

## S08 : coller un tableau depuis Excel et obtenir du `booktabs`

Un chercheur copie un tableau de chiffres depuis LibreOffice Calc ou Excel, le colle dans l'éditeur de tableaux, fusionne deux colonnes d'en-tête et aligne les nombres à droite. Wathiqa produit un environnement `table` + `tabular` avec `\toprule`, `\midrule`, `\bottomrule` et `\multicolumn`, sans filets verticaux superflus.

## S09 : dessiner un schéma TikZ à la souris sans débordement de marge

Un enseignant place 4 nœuds sur la grille magnétique du Canvas TikZ, relie leurs ancres par des flèches et saisit une formule `$f(x)$`. `.wathiqa/schema1.wfig.json` génère `figures/schema1.tex` avec uniquement les `\usetikzlibrary` nécessaires, aux couleurs du thème, et vérifie en compilation `standalone` (< 1 s) qu'il n'y a pas d'`Overfull \hbox`.

## S10 : modifier à la main un fichier généré sans perdre son travail

Un utilisateur ouvre `figures/schema1.tex` en mode code pour ajouter une option TikZ manuelle, enregistre, puis rouvre plus tard le schéma dans le canvas. Wathiqa vérifie `wathiqa-hash`, détecte la modification manuelle et demande explicitement s'il faut garder la version manuelle (qui passe en code brut protégé) ou revenir à la version visuelle.
