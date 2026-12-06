"""P2 operational model: disposable scalar episodes, no browser/runtime imports.

This models virtual projections atomically. It is not a DOM undo algorithm or a
proof of production cache/callback ownership. See p2-transaction-foundation.md.
"""
from types import MappingProxyType

from model import P2, ScalarFault, text, typed, typed_record


def snapshot(commit):
    projections = commit.record()["text"]
    return {"sequence": commit.sequence, "state": typed_record(commit.state),
            "derived": typed_record(commit.derived),
            "dom": projections.get(".out", []), "projections": projections}


class _Episode:
    def __init__(self, model, base):
        self.model = model
        self.working = dict(base)
        self.written = set()
        self.pending = list(model.effects)
        self.frames = []
        self.active_effect = None
        self.phase = "entry"
        # Append-only observations survive disposal of reversible episode state.
        self.events = []

    def value(self, expression):
        return self.model.evaluate(expression, self.working,
                                   self.frames[-1] if self.frames else None)

    def execute(self, body):
        for statement in body:
            if "if" in statement:
                self.execute(statement["then"] if self.value(statement["if"]) else statement["else"])
            elif "show" in statement:
                value = self.value(statement["show"])
                self.events.append({"kind": "show", "phase": self.phase,
                                    "source": statement["source"], "scalar": typed(value), "text": text(value)})
            else:
                value = self.value(statement["expression"])
                target = statement["assign"]
                frame = self.frames[-1]
                if target in frame:
                    frame[target] = value
                else:
                    self.working[target] = value
                    self.written.add(target)

    def invoke(self, action, arguments):
        # Evaluate external arguments in the committed environment, before the
        # invocation's own bindings exist. Frames never occupy persistent cells.
        values = [self.value(argument) for argument in arguments]
        self.phase = action["id"]
        self.frames.append(dict(zip(action["params"], values)))
        try:
            self.execute(action["body"])
        finally:
            self.frames.pop()
        while self.pending:
            effect = self.pending.pop(0)
            if effect["watch"] not in self.written:
                continue
            self.active_effect = self.phase = effect["id"]
            payload = {"effect": effect["id"], "watch": effect["watch"],
                       "scalar": typed(self.working[effect["watch"]])}
            self.events.extend({"kind": kind, **payload} for kind in ("notify", "effect-enter"))
            self.frames.append({})
            outcome = "error"
            try:
                self.execute(effect["body"])
                outcome = "ok"
            finally:
                self.frames.pop()
                self.events.append({"kind": "effect-exit", "effect": effect["id"], "outcome": outcome})
            self.active_effect = None

    def dispose(self):
        self.working.clear()
        self.written.clear()
        self.pending.clear()
        self.frames.clear()
        self.active_effect = None

    def resources(self):
        return {"tentativeCells": len(self.working), "pendingWrites": sorted(self.written),
                "pendingEffects": [effect["id"] for effect in self.pending],
                "frames": [sorted(frame) for frame in self.frames], "activeEffect": self.active_effect}


def run_p2(model, steps):
    source = {}
    try:
        for declaration in model.declarations:
            if declaration["kind"] == "let":
                source[declaration["id"]] = model.evaluate(declaration["expression"], source)
        committed = model.snapshot(source, 0)
    except ScalarFault as error:
        # No previous commit exists. P2 action recovery cannot invent one.
        return {"validation": "accept", "policy": P2, "initial": None, "status": "FAILED",
                "initialFailure": {"code": str(error), "phase": "initialization",
                                   "partial": typed_record(source.items())},
                "steps": [{"outcome": "dispatch-rejected", "status": "FAILED", "events": [],
                           "snapshot": None} for _ in steps]}
    source = MappingProxyType(source)
    result = {"validation": "accept", "policy": P2, "status": "ACTIVE",
              "initial": snapshot(committed), "steps": []}
    for step in steps:
        episode = _Episode(model, source)
        try:
            episode.invoke(model.actions[step["action"]], step["args"])
            episode.phase = "stabilization"
            # Calculate every getter and virtual projection before replacing any
            # committed state. A fault here discards even successful effect writes.
            next_commit = model.snapshot(episode.working, committed.sequence + 1)
            next_source = MappingProxyType(dict(episode.working))
        except ScalarFault as error:
            entry = {"outcome": "episode-abort", "status": "ACTIVE", "events": episode.events,
                     "diagnostic": {"code": str(error), "action": step["action"], "phase": episode.phase},
                     "failedTentativeSource": typed_record(episode.working.items()),
                     "snapshot": snapshot(committed)}
        else:
            source, committed = next_source, next_commit
            entry = {"outcome": "commit", "status": "ACTIVE", "events": episode.events,
                     "commit": snapshot(committed)}
        finally:
            episode.dispose()
        entry["resources"] = episode.resources()
        result["steps"].append(entry)
    return result
