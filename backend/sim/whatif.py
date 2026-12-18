"""Make the ready-made "what if" runs listed in data/whatif.json, and runs/index.json.

    python -m sim.whatif

Each what-if run uses the same seed as the main run, so the only difference is the news.
"""
from __future__ import annotations

import json
from dataclasses import replace
from pathlib import Path

from .data import DATA_DIR, load_scenario
from .run import Config, fact_checks, fit_report, run, write_run
from .zh import zh

RUNS_DIR = Path(__file__).resolve().parents[2] / "frontend" / "public" / "runs"


def apply(scenario, spec: dict):
    scenario.events = [e for e in scenario.events if e.id not in set(spec.get("remove", []))]
    for ev in scenario.events:
        for k, sig in spec.get("change", {}).get(ev.id, {}).items():
            ev.signals[k] = sig
    return scenario


def main_seed() -> int:
    """The seed of the main run (so the what-if runs are comparable with it)."""
    try:
        with (RUNS_DIR / "latest.json").open() as f:
            return json.loads(f.readline() and f.readline().rstrip(",\n"))["config"]["seed"]
    except Exception:  # noqa: BLE001 - no main run yet
        return Config.seed


def build_index() -> list[dict]:
    """runs/index.json: the list of saved runs the website can show."""
    out = [{"file": "runs/latest.json", "title": zh("The real story (hand-typed news numbers)"),
            "about": zh("The main run."), "kind": "main"}]
    if (RUNS_DIR / "llm.json").exists():
        out.append({"file": "runs/llm.json", "title": zh("The real story (news read by an LLM)"),
                    "about": zh("Mood numbers written by an LLM, then calibrated."), "kind": "llm"})
    for spec in json.loads((DATA_DIR / "whatif.json").read_text())["runs"]:
        if (RUNS_DIR / f"whatif-{spec['id']}.json").exists():
            out.append({"file": f"runs/whatif-{spec['id']}.json", "title": zh("What if: ") + zh(spec["title"]),
                        "about": zh(spec["about"]), "kind": "whatif"})
    (RUNS_DIR / "index.json").write_text(json.dumps(out, indent=1) + "\n")
    return out


def main() -> None:
    cfg = replace(Config(), seed=main_seed())
    for spec in json.loads((DATA_DIR / "whatif.json").read_text())["runs"]:
        sc = apply(load_scenario(cfg.ticks_per_day), spec)
        msgs = run(cfg, sc)
        msgs[0]["whatif"] = {"id": spec["id"], "title": zh(spec["title"]), "about": zh(spec["about"])}
        msgs[0]["fit"] = fit_report(msgs)
        path = RUNS_DIR / f"whatif-{spec['id']}.json"
        write_run(msgs, path)
        print(f"{spec['title']}: final price ${msgs[-1]['price']:.2f} -> {path.name}")
    print(f"Index: {len(build_index())} runs")


if __name__ == "__main__":
    main()
