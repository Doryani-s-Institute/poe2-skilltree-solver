# AGENTS.md

This document guides AI coding assistants and maintainers working in `Doryani-s-Institute/poe2-skilltree-solver` (**PoE2 Passive Tree Optimal Route Solver**).

---

## 1. Project Overview

**PoE2 Passive Tree Optimal Route Solver** computes optimal passive tree routes, jewel socket searches (`S01`–`S60`), and multi-weapon-set joint Steiner trees (`Weapon Set I / II / III`) for **Path of Exile 2 (PoE2)** completely offline.

One repository produces three surfaces from a shared Go + JS core:

1. **Desktop App (`poe2-passive-solver_v<N>.exe`)**
   - Built from `src/main.go` (`CGO_ENABLED=0`) using `github.com/egoist/mygo` + WebView2 with the Go multi-core solver.
2. **Standalone Offline HTML / GitHub Pages (`index.html`)**
   - Built deterministically from `src/frontend/` via `python tools/build_standalone_html.py index.html`.
   - Served live at `https://doryani-s-institute.github.io/poe2-skilltree-solver` (must remain mentioned as 「网页版」 in the top 10 lines of `README.md`).
3. **Headless CLI (`passive-solver-cli`)**
   - Built from `src/cmd/passive-solver-cli` (`CGO_ENABLED=0`).
   - Provides JSON `info`, `sockets`, `search`, `solve`, `path`, `encode`, `decode`, and `self-test` commands.
   - Prefers a sibling `resources/` directory beside the deployed executable (matched case-insensitively on Windows), with explicit `--solver-dir` and `POE2_PASSIVE_SOLVER_DIR` overrides.

### Domain & Versioning Guardrails

- Target game is **Path of Exile 2 (PoE2)** only; never mix PoE1 passive tree rules into PoE2 logic.
- **Version single source of truth**: `VERSION` (SemVer `MAJOR.MINOR.PATCH`). Run `python tools/version.py` to verify alignment across `src/main.go`, `src/frontend/index.html`, and `src/frontend/app.js` (use `python tools/version.py --write` when bumping a release).
- **Standalone HTML parity**: Whenever anything under `src/frontend/` changes, rebuild `index.html` with `python tools/build_standalone_html.py index.html` and keep them byte-identical.
- **Keep generated binaries out of Git**: `*.exe`, `dist/`, `*.log`, and `__pycache__/` are gitignored. Never run destructive `git clean -fdx` blindly in a workspace checkout that stores local delivered `.exe` / `poe2-passive-solver_v*.html` files.

---

## 2. Repository Structure

```text
.
├── VERSION                              # Canonical SemVer version (checked by tools/version.py)
├── index.html                           # Rebuilt standalone offline web app & GitHub Pages entry
├── README.md                            # Chinese user guide (top 10 lines MUST keep GitHub Pages 网页版 URL)
├── AGENTS.md                            # This AI engineering & release workflow guide
├── src/
│   ├── main.go                          # MyGo desktop application entrypoint
│   ├── go.mod / go.sum                  # Pure-Go module dependencies (CGO_ENABLED=0)
│   ├── cmd/
│   │   └── passive-solver-cli/          # Headless CLI entrypoint and contract/runtime tests
│   ├── internal/
│   │   ├── solver/                      # Steiner DP, LNS, max-jewels, weapon-sets joint solver & oracle tests
│   │   └── store/                       # Plan persistence, POE2J2/POE2P2 & PoB2 XML round-trip codec
│   └── frontend/                        # Modular JS/HTML/CSS + embedded tree_1_0.json & WebP sprites
├── tools/
│   ├── check_regression.py              # Local Go JSON + offline Edge regression gate
│   ├── version.py                       # VERSION consistency checker / updater
│   ├── build_standalone_html.py         # Deterministic standalone index.html generator
│   ├── build_tree_data.py               # Game tree & sprite data rebuild helper (see tools/BUILD.md)
│   └── BUILD.md                         # Offline HTML & data rebuild instructions
├── tests/
│   ├── required.json / *.required.json  # Mandatory Go & Edge regression test manifests
│   └── *.cjs                            # Playwright offline Edge browser regressions (bridge, mobile, sockets, share_context, etc.)
└── .github/
    └── workflows/
        └── regression.yml               # Lightweight Ubuntu CI (vet, cross-OS compile, fast store/CLI tests, version & index.html parity)
```

---

## 3. Standard Development & Quality Gate Workflow

1. **Never develop directly on `main`**: Cut one focused branch per change from latest `main` (`feat/<topic>`, `fix/<topic>`, `perf/<topic>`, `docs/<topic>`, `chore/<topic>`).
2. **Keep Go and Browser solvers in sync**: Behavioral changes to routing, constraints, weapon sets, or plan codes must preserve parity between `src/internal/solver` (Go) and `src/frontend/js/` (Browser) and include regression cases in `tests/`.
3. **Run local quality gates before committing**:
   ```powershell
   # From repository root (PowerShell 5.1+):
   Push-Location src
   go vet ./...
   Pop-Location
   python tools/check_regression.py
   python tools/version.py
   python tools/build_standalone_html.py rebuilt.html
   # Verify rebuilt.html matches index.html, then remove rebuilt.html
   ```
   For browser & CLI parity verification, build a temporary CLI (or set `PASSIVE_TEST_CLI` to a freshly built CLI) and run:
   ```powershell
   python tools/check_regression.py --edge
   ```
4. **Never skip required local tests**: `tools/check_regression.py` reads `go test -count=1 -json` events and fails if any required test in `tests/*.required.json` is missing, renamed, or skipped.
5. **Lightweight GitHub Actions rule**: Keep `.github/workflows/regression.yml` Actions pinned to full commit SHAs and restricted to **low-load checks only** on `ubuntu-latest` (`go vet`, cross-OS test compilation, fast `./internal/store` & `./cmd/passive-solver-cli` unit tests, `tools/version.py`, and standalone `index.html` parity). Never add high-load checks to `.github/workflows/` (such as full Go solver regressions, Playwright/Edge browser regressions, or Windows binary builds); run those locally before opening/merging PRs.
6. **Respect approval gates**: Never push, open/merge PRs, publish releases, or delete branches without explicit maintainer confirmation.
