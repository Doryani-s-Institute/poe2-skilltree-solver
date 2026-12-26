"""Update or verify version fields for both clients before HTML generation."""
import argparse
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    version = (ROOT / "VERSION").read_text().strip()
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise SystemExit("Expected semantic version")
    short = version.removesuffix(".0.0")
    for filename, fields in {
        "src/main.go": [('AppVersion:', version), ('角色天赋最优路线求解器 v', short)],
        "src/frontend/index.html": [('角色天赋最优路线求解器 v', short), ('muted-small">v', version)],
        "src/frontend/app.js": [('appVersion:', version)],
    }.items():
        path = ROOT / filename
        source = updated = path.read_text(encoding="utf-8")
        for label, value in fields:
            pattern = '(' + re.escape(label) + r'\s*"?)[0-9]+(?:\.[0-9]+)*'
            updated, count = re.subn(pattern, lambda m: m[1] + value, updated)
            if count != 1:
                raise SystemExit(f"{filename}: unexpected count for {label}: {count}")
        if updated != source:
            if not args.write:
                raise SystemExit(f"{filename}: run python tools/version.py --write")
            path.write_bytes(updated.encode())


if __name__ == "__main__":
    main()
