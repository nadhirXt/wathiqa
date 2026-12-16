# Distribution TinyTeX embarquée (~250 Mo)

Ce dossier reçoit la distribution **TinyTeX** autonome bundlée dans les installateurs Wathiqa (`.deb`, `.AppImage`, `.msi`, `.dmg`) afin que le premier PDF compile hors ligne en moins de 30 secondes sur une machine vierge, sans terminal ni configuration.

Pour peupler ce dossier avant de générer les installateurs `v1.0` :

```bash
python3 scripts/prepare_tinytex.py --install
python3 scripts/prepare_tinytex.py --check
```

Les binaires TinyTeX (~250 Mo) sont volontairement ignorés par Git (`.gitignore`) ; seul ce fichier est suivi dans le dépôt.
