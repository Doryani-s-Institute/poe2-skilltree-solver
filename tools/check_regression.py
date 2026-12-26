"""Local/CI regression gate. Run with Python, Go, Node, Edge and playwright-core."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
TESTS = ROOT / "tests"


def required():
    cases = set()
    scripts = set()
    for manifest in [TESTS / "required.json", *sorted(TESTS.glob("*.required.json"))]:
        spec = json.loads(manifest.read_text(encoding="utf-8"))
        cases.update(spec["go"])
        scripts.update(spec["edge"])
    if not cases or not scripts:
        raise ValueError("empty regression manifest")
    return cases, scripts


def verify(events, expected):
    passed = set()
    problems = []
    for e in events:
        key = e.get("Package", "") + "/" + e.get("Test", "")
        action = e["Action"]
        if action == "pass" and "Test" in e:
            passed.add(key)
        if action == "fail" or (action == "skip" and "Test" in e):
            problems.append(f"{action} {key}")
    problems.extend("missing " + key for key in sorted(expected - passed))
    if problems:
        raise ValueError("\n".join(problems))
    print(f"Go: {len(passed)} passed including all {len(expected)} required tests")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--go-log", type=Path, help="verify a pre-recorded go test -json log")
    parser.add_argument("--edge", action="store_true", help="run all offline browser tests")
    args = parser.parse_args()
    cases, scripts = required()
    if args.edge:
        files = {p.name for p in TESTS.glob("*.cjs")}
        missing = scripts - files
        if missing:
            raise ValueError(f"missing Edge tests: {sorted(missing)}")
        for name in sorted(files):
            subprocess.run(["node", str(TESTS / name)], cwd=ROOT, check=True, timeout=180)
            print("PASS", name, flush=True)
    elif args.go_log:
        with args.go_log.open(encoding="utf-8-sig") as f:
            verify((json.loads(line) for line in f if line.strip()), cases)
    else:
        result = subprocess.run(["go", "test", "-count=1", "-json", "-timeout", "15m", "./..."],
                                cwd=ROOT / "src", stdout=subprocess.PIPE)
        events = [json.loads(line) for line in result.stdout.splitlines() if line]
        for event in events:
            if "Output" in event:
                print(event["Output"], end="")
        result.check_returncode()
        verify(events, cases)


if __name__ == "__main__":
    try:
        main()
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        sys.exit(str(exc))
