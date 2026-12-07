#!/usr/bin/env python3
"""Compare separately built merged-main and candidate compiler output, no rewrites."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

parser = argparse.ArgumentParser()
for name in ("baseline-bin", "baseline-private", "candidate-bin", "candidate-private", "output"):
    parser.add_argument("--" + name, type=Path, required=True)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
report = {"baseline": "032fcb0", "method": "Separate archived-main and candidate Release compiler binaries; identical source inputs", "modes": {}}
with tempfile.TemporaryDirectory(prefix="jtml-p2-parity-") as temporary:
    for mode, flags in (("default", []), ("compat", ["--compat"]), ("debug", ["--debug"]), ("P3", [])):
        trees = []
        for version in ("baseline", "candidate"):
            output = Path(temporary) / version / mode
            binary = getattr(args, version + ("_private" if mode == "P3" else "_bin")).resolve()
            fixture = root / ("tests/fixtures/core_reference/lifecycle-action-prefix.jtml" if mode == "P3" else "tests/fixtures/performance/composition.jtml")
            command = [str(binary), str(fixture), str(output)] if mode == "P3" else [str(binary), "build", str(fixture), "--target", "browser", "--out", str(output), *flags]
            result = subprocess.run(command, cwd=root, capture_output=True, text=True, timeout=60)
            assert result.returncode == 0, result.stderr
            trees.append({str(path.relative_to(output)): path.read_bytes() for path in output.rglob("*") if path.is_file()})
        assert trees[0] == trees[1], mode + " asset parity failed"
        report["modes"][mode] = {name: {"raw": len(data), "gzip": len(gzip.compress(data, mtime=0)), "sha256": hashlib.sha256(data).hexdigest()} for name, data in sorted(trees[1].items())}
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(report, indent=2) + "\n")
print("PASS separate-compiler public/default/compat/debug/P3 asset parity:", sum(len(mode) for mode in report["modes"].values()), "files")
