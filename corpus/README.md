# Corpus de Référence (`corpus/` — LECTURE SEULE)

> **Règle absolue :** aucun agent IA ni aucun test ne doit jamais modifier, reformater ou compiler sur place un fichier de ce dossier. Toutes les compilations de test passent par des copies temporaires dans `/tmp` via `python3 scripts/verify_corpus.py --compile`.

Contenu (20 fichiers `.tex`, verrouillés par empreinte SHA-256 dans `manifest.json`) :

1. **4 points d'entrée / préambules réels du créateur** (`main.tex`, `main (copy 1).tex`, `main (copy 2).tex`, `main (copy 3).tex`) : testent la préservation octet par octet des préambules riches, palettes corporate, pages de garde TikZ et `\input` / `\include`.
2. **16 documents complets autonomes** (`01-` à `16-`) : compilent sous TeX Live (`pdflatex` ou `lualatex`) et couvrent l'arabe RTL/LTR, les mathématiques, les images côte à côte (`subcaption`), les tableaux (`booktabs`/`multirow`/`tabularx`), TikZ, `tcolorbox`, Beamer, les macros personnalisées et les benchmarks de 10 pages.

*Pour remplacer plus tard un fichier de test par un nouveau document personnel, mettre à jour le fichier puis régénérer l'empreinte avec `python3 scripts/verify_corpus.py --init-manifest`.*
