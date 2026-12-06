"""Reproducible model-only evidence. Never labels current Chromium behavior P2."""
import argparse
import hashlib
import json
from pathlib import Path

from model import P2, run_trace
from p2_checks import check_trace
from p2_fixtures import prefix_case, effects_case, stabilization_case, step


def report():
    cases = [
        ("action-prefix-recovery", prefix_case(), [step("step", 4), step("step", 0), step("step", 2)]),
        ("effect-prefix-recovery", effects_case(), [step("step", 4), step("step", 0), step("step", 2)]),
        ("stabilization-recovery", stabilization_case(), [step("step", 0), step("step", 4)]),
        ("repeated-abort-noop-recovery", prefix_case(),
         [entry for _ in range(100) for entry in (step("step", 0), step("noop", 7))] + [step("step", 4)]),
    ]
    rows = []
    for name, program, steps in cases:
        trace = run_trace(program, steps, P2)
        check_trace(trace)
        encoded = json.dumps({"program": program, "steps": steps}, sort_keys=True, separators=(",", ":")).encode()
        rows.append({"id": name, "inputASTSHA256": hashlib.sha256(encoded).hexdigest(), "trace": trace})
    return {"scope": "Independent root scalar virtual-projection model", "policy": P2,
            "productionP2Implemented": False, "browserP2Verified": False, "cases": rows}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    arguments = parser.parse_args()
    arguments.output.parent.mkdir(parents=True, exist_ok=True)
    arguments.output.write_text(json.dumps(report(), indent=2, allow_nan=False) + "\n")
    print("PASS independent P2 model-only evidence:", arguments.output)
