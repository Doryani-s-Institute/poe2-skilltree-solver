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

## 离线排名内核

常规 HTML 构建沿用仓库内的 pob2-core.js。维护内核时使用配套的本机 PoB2 0.28.0 桥、web/v1 与固定的 web/v4 SDK，运行以下命令。

```powershell
python tools/build_squire_web.py "$bridge/web/v1/pob2-core.js" "$bridge" src/frontend/js/pob2-core.js
python tools/build_standalone_html.py index.html
```

两个工作线程使用同一份游戏数据。排名专用模块在独立线程中加载，玩家与侍从沿用原有会话。每次从空白 Lua 环境启动，避免恢复旧版基石逻辑。
