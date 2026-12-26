# Rebuild the offline tree

Run from the repository root with Python 3.10 or later. The checked-in assets are sufficient for the offline page.

```sh
python tools/build_standalone_html.py index.html
```

For a data update, supply a folder containing passive_10_tw.json, passive_10_us.json, skills.webp and frame.webp. The bilingual reference page must define window.__TREE_DATA__ and window.__SPRITE_DATA_URIS__. Build into a separate directory and review before replacing assets.

```sh
python tools/build_tree_data.py --input-dir snapshots --reference-html reference.html --output-dir candidate
```

To also sync a local CLI, pass --sync-script with the path to its trusted sync.ps1. The optional --sync-headless flag retains workspace discovery.
