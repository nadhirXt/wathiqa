# Corpus de référence (`corpus/`, lecture seule)

Aucun script ni test ne doit modifier, reformater ou compiler sur place un fichier de ce dossier. Toutes les compilations de test passent par des copies temporaires dans `/tmp` via `python3 scripts/verify_corpus.py --compile`.

Le corpus contient 20 fichiers `.tex`, verrouillés par empreinte SHA-256 dans `manifest.json` :

1. Quatre points d'entrée multi-fichiers réels (`main.tex`, `main (copy 1).tex`, `main (copy 2).tex`, `main (copy 3).tex`) pour tester la préservation octet par octet des préambules riches, palettes, pages de garde TikZ et `\input` / `\include`.
2. Seize documents complets autonomes (`01-` à `16-`) qui compilent sous TeX Live (`pdflatex` ou `lualatex`) et couvrent l'arabe RTL/LTR, les mathématiques, les images côte à côte (`subcaption`), les tableaux (`booktabs`/`multirow`/`tabularx`), TikZ, `tcolorbox`, Beamer, les macros personnalisées et des benchmarks de 10 pages.

Pour remplacer un fichier de test par un nouveau document, mettre à jour le fichier puis régénérer l'empreinte avec `python3 scripts/verify_corpus.py --init-manifest`.
