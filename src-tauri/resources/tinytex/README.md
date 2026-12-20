# Distribution TinyTeX embarquée (optionnelle, ~250 Mo)

Ce dossier peut recevoir une distribution TinyTeX autonome bundlée dans les installateurs Wathiqa (`.deb`, `.AppImage`, `.msi`, `.dmg`) pour compiler hors ligne sur une machine sans TeX Live ni MiKTeX.

Pour peupler ce dossier avant de générer un installateur autonome :

```bash
python3 scripts/prepare_tinytex.py --install
python3 scripts/prepare_tinytex.py --check
```

Les binaires TinyTeX sont ignorés par Git (`.gitignore`). Seul ce fichier est suivi dans le dépôt.
