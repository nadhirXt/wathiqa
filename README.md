# Wathiqa — Visual LaTeX & TikZ Studio

Éditeur LaTeX de bureau moderne, hors-ligne et open source (**GPL-3.0**), combinant la fluidité visuelle de Word/Figma avec des fichiers `.tex` 100 % standards et compatibles TeX Live / TeXmaker / TeXstudio / Overleaf.

## Documentation de référence

- [PLAN_WATHIQA.md](./PLAN_WATHIQA.md) — Principes non négociables, décisions validées et feuille de route par jalons.
- [ARCHITECTURE.md](./ARCHITECTURE.md) — Stack technique, compilation à deux vitesses et protection par empreinte (`wathiqa-hash`).
- [SCENARIOS.md](./SCENARIOS.md) — 10 scénarios d'usage concrets guidant la conception.
- [TACHES.md](./TACHES.md) — Liste ordonnée des tâches atomiques pour les agents IA (une tâche à la fois).

## Commandes de vérification

```bash
# Tests unitaires TypeScript purs (sans réseau)
~/.nvm/versions/node/v24.22.0/bin/node --test packages/transpilers/**/*.test.ts

# Vérification lecture seule du corpus (empreintes SHA-256 des 20 fichiers)
python3 scripts/verify_corpus.py

# Compilation complète du corpus sur copies temporaires (/tmp)
python3 scripts/verify_corpus.py --compile
```

## Licence

GNU General Public License v3.0 (`GPL-3.0-only`). Dépôt strictement local et privé jusqu'à validation finale par le créateur.
