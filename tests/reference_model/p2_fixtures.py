"""Hand-authored semantic ASTs for the P2 model; no compiler/source parser inputs."""
from model import EXPERIMENT

ORIGIN = {"file": "independent-p2-ast", "line": 1, "column": 1}


def number(value):
    return {"literal": {"kind": "number", "value": str(value)}}


def scalar(value):
    return {"literal": {"kind": "boolean" if type(value) is bool else "string", "value": value}}


def read(key):
    return {"read": key}


def binary(op, left, right):
    return {"binary": op, "left": left, "right": right}


def declaration(key, kind, expression):
    return {"id": key, "name": key, "kind": kind, "expression": expression, "source": ORIGIN}


def assign(key, expression):
    return {"assign": key, "expression": expression, "source": ORIGIN}


def show(expression):
    return {"show": expression, "source": ORIGIN}


def action(key, body, params=()):
    return {"id": key, "name": key, "body": body, "params": list(params), "source": ORIGIN}


def effect(key, watch, line, body):
    return {"id": key, "watch": watch, "body": body, "source": {**ORIGIN, "line": line}}


def step(key="step", *args):
    return {"action": key, "args": [number(value) for value in args]}


def program(declarations, actions, effects=(), observed=()):
    return {"schema_version": 1, "profile": EXPERIMENT, "scope": "root",
            "declarations": declarations, "actions": actions, "effects": list(effects),
            "observers": [{"id": ".out", "source": ORIGIN, "segments": [read(key) for key in observed]}]}


def prefix_case():
    return program([
        declaration("x", "let", number(2)), declaration("sum", "let", number(0)),
        declaration("inverse", "get", binary("/", number(1), read("x"))),
        declaration("double", "get", binary("*", read("x"), number(2))),
    ], [action("step", [assign("sum", binary("+", read("sum"), number(1))),
                       assign("x", read("step::n")), show(read("sum")), show(read("double")),
                       assign("sum", binary("/", number(1), read("x")))], ["step::n"]),
        action("noop", [assign("noop::n", binary("+", read("noop::n"), number(1)))], ["noop::n"])],
        [effect("E1", "x", 10, [show(read("inverse"))])], ["x", "sum", "inverse", "double"])


def effects_case():
    return program([
        declaration("trigger", "let", number(0)), declaration("divisor", "let", number(2)),
        declaration("delivered", "let", number(0)), declaration("blocked", "let", number(0)),
        declaration("quotient", "get", binary("/", number(1), read("divisor"))),
    ], [action("step", [assign("trigger", read("step::n"))], ["step::n"])], [
        effect("E1", "trigger", 10, [assign("delivered", binary("+", read("delivered"), number(1))),
                                     show(read("quotient")), assign("divisor", read("trigger"))]),
        effect("E2", "trigger", 20, [show(read("quotient"))]),
        effect("E3", "trigger", 30, [assign("blocked", binary("+", read("blocked"), number(1)))])
    ], ["divisor", "delivered", "blocked", "quotient"])


def stabilization_case():
    return program([
        declaration("divisor", "let", number(2)), declaration("trigger", "let", number(0)),
        declaration("count", "let", number(0)),
        declaration("quotient", "get", binary("/", number(1), read("divisor"))),
        declaration("chain", "get", binary("*", read("quotient"), number(2))),
        declaration("safe", "get", binary("*", read("count"), number(2))),
    ], [action("step", [assign("trigger", read("step::n"))], ["step::n"])], [
        effect("E1", "trigger", 10, [assign("count", binary("+", read("count"), number(1))),
                                     assign("divisor", read("trigger")), show(read("count"))])
    ], ["chain", "safe"])


def values(record):
    return {key: value["value"] for key, value in record.items()}


