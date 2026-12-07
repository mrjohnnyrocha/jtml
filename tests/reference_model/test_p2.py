"""Independently authored P2 arithmetic/episode witnesses; no production inputs."""
import copy
import unittest
from unittest.mock import patch

from model import P2, P3, Unsupported, run_trace
from p2 import _Episode
from p2_checks import check_trace

from p2_fixtures import (prefix_case, effects_case, stabilization_case, program, declaration,
                         action, assign, show, read, number, scalar, binary, step, values)


class P2Tests(unittest.TestCase):
    def run_checked(self, source, steps):
        trace = run_trace(source, steps, P2)
        check_trace(trace)
        return trace

    def test_explicit_policy_only_and_p3_keeps_terminal_prefix(self):
        source = prefix_case()
        self.assertEqual(run_trace(source, [step("step", 0)]), {"validation": "PENDING_POLICY"})
        with self.assertRaises(Unsupported):
            run_trace(source, [], "P2")
        p3 = run_trace(source, [step("step", 0), step("step", 4)], P3)
        self.assertEqual(p3["steps"][0]["failedPartial"]["x"]["value"], 0)
        self.assertEqual(p3["steps"][1]["outcome"], "dispatch-rejected")
        p2 = self.run_checked(source, [step("step", 0), step("step", 4)])
        self.assertEqual([entry["outcome"] for entry in p2["steps"]], ["episode-abort", "commit"])

    def test_action_failure_after_a_commit_restores_latest_not_initial_state(self):
        trace = self.run_checked(prefix_case(), [step("step", 4), step("step", 0), step("step", 2)])
        first, failed, recovered = trace["steps"]
        self.assertEqual(values(first["commit"]["state"]), {"sum": 0.25, "x": 4})
        self.assertEqual(values(first["commit"]["derived"]), {"double": 8, "inverse": 0.25})
        self.assertEqual(values(failed["failedTentativeSource"]), {"sum": 1.25, "x": 0})
        self.assertEqual([event["text"] for event in failed["events"]], ["1.25", "0"])
        self.assertEqual(failed["snapshot"], first["commit"])
        self.assertEqual(values(recovered["commit"]["state"]), {"sum": 0.5, "x": 2})
        self.assertEqual(recovered["commit"]["sequence"], 2)

    def test_effect_writes_roll_back_but_delivery_history_survives(self):
        trace = self.run_checked(effects_case(), [step("step", 4), step("step", 0), step("step", 2)])
        first, failed, recovered = trace["steps"]
        self.assertEqual(failed["diagnostic"]["phase"], "E2")
        self.assertEqual(values(failed["failedTentativeSource"]),
                         {"trigger": 0, "divisor": 0, "delivered": 2, "blocked": 1})
        self.assertEqual([e["effect"] for e in failed["events"] if e["kind"] == "notify"], ["E1", "E2"])
        self.assertEqual([e["text"] for e in failed["events"] if e["kind"] == "show"], ["0.25"])
        self.assertEqual(failed["events"][-1], {"kind": "effect-exit", "effect": "E2", "outcome": "error"})
        self.assertEqual(failed["snapshot"], first["commit"])
        self.assertEqual(values(recovered["commit"]["state"]),
                         {"trigger": 2, "divisor": 2, "delivered": 2, "blocked": 2})
        self.assertEqual(values(recovered["commit"]["derived"]), {"quotient": 0.5})

    def test_final_getter_fault_discards_successful_effect_writes(self):
        trace = self.run_checked(stabilization_case(), [step("step", 0), step("step", 4)])
        failed, recovered = trace["steps"]
        self.assertEqual(failed["diagnostic"]["phase"], "stabilization")
        self.assertEqual([e["outcome"] for e in failed["events"] if e["kind"] == "effect-exit"], ["ok"])
        self.assertEqual([e["text"] for e in failed["events"] if e["kind"] == "show"], ["1"])
        self.assertEqual(failed["snapshot"], trace["initial"])
        self.assertEqual(values(failed["snapshot"]["derived"]), {"chain": 1, "quotient": 0.5, "safe": 0})
        self.assertEqual(values(recovered["commit"]["derived"]), {"chain": 0.5, "quotient": 0.25, "safe": 2})

    def test_repeated_failures_do_not_replay_writes_effects_or_frames(self):
        entries = [entry for _ in range(100) for entry in (step("step", 0), step("noop", 7))]
        entries.append(step("step", 4))
        trace = self.run_checked(prefix_case(), entries)
        for failed, noop in zip(trace["steps"][::2], trace["steps"][1::2]):
            self.assertEqual(failed["outcome"], "episode-abort")
            self.assertEqual([event["text"] for event in failed["events"]], ["1", "0"])
            self.assertEqual(noop["events"], [])
            self.assertEqual(noop["commit"]["state"], trace["initial"]["state"])
        self.assertEqual(trace["steps"][-1]["commit"]["sequence"], 101)
        self.assertEqual(len([e for e in trace["steps"][-1]["events"] if e["kind"] == "notify"]), 1)

    def test_repeated_effect_and_final_faults_do_not_accumulate_writes(self):
        for source, historical_shows in ((effects_case(), ["0.5"]), (stabilization_case(), ["1"])):
            trace = self.run_checked(source, [step("step", 0)] * 100 + [step("step", 4)])
            for failed in trace["steps"][:-1]:
                self.assertEqual(failed["snapshot"], trace["initial"])
                self.assertEqual([event["text"] for event in failed["events"] if event["kind"] == "show"],
                                 historical_shows)
            committed = trace["steps"][-1]["commit"]
            self.assertEqual(committed["sequence"], 1)
            for counter in ("delivered", "blocked", "count"):
                if counter in committed["state"]:
                    self.assertEqual(committed["state"][counter]["value"], 1)

    def test_parameter_assignment_then_failure_and_getter_owner_scope(self):
        source = prefix_case()
        source["actions"].append(action("shadow", [assign("shadow::x", number(0)), show(read("inverse")),
            assign("x", read("shadow::x")), show(read("inverse"))], ["shadow::x"]))
        failed, good = self.run_checked(source, [step("shadow", 99), step("step", 4)])["steps"]
        self.assertEqual([e["text"] for e in failed["events"]], ["0.5"])
        self.assertEqual(values(good["commit"]["derived"]), {"double": 8, "inverse": 0.25})
        self.assertEqual(set(good["commit"]["state"]), {"x", "sum"})

    def test_fault_at_every_write_position_restores_all_cells(self):
        for fault_at in range(5):
            source = prefix_case()
            body = [assign("x", number(value)) for value in (3, 4, 5, 6)]
            body.insert(fault_at, assign("sum", binary("/", number(1), number(0))))
            source["actions"][0]["body"] = body
            failed, noop = self.run_checked(source, [step("step", 4), step("noop", 7)])["steps"]
            self.assertEqual(failed["snapshot"]["state"], noop["commit"]["state"])
            self.assertEqual(noop["events"], [])

    def test_typed_cells_signed_zero_and_lazy_guards(self):
        source = program([declaration("zero", "let", number("-0")),
            declaration("gate", "let", scalar(False)), declaration("word", "let", scalar("old")),
            declaration("label", "get", binary("+", read("word"), scalar("!")))], [
            action("bad", [assign("gate", scalar(True)), assign("word", scalar("new")),
                assign("zero", binary("/", number(1), number(0)))]),
            action("good", [show({"select": scalar(True), "then": number(7),
                                   "else": binary("/", number(1), number(0))})])], observed=["zero", "gate", "label"])
        trace = self.run_checked(source, [step("bad"), step("good")])
        self.assertEqual(values(trace["steps"][0]["snapshot"]["state"]), {"zero": "-0", "gate": False, "word": "old"})
        self.assertEqual(trace["steps"][1]["events"][0]["text"], "7")
        self.assertEqual(values(trace["steps"][1]["commit"]["derived"]), {"label": "old!"})

    def test_same_value_writes_notify_once_and_no_dom_change_still_commits(self):
        source = prefix_case()
        source["actions"].append(action("same", [assign("x", read("x"))]))
        trace = self.run_checked(source, [step("same"), step("same")])
        for sequence, entry in enumerate(trace["steps"], 1):
            self.assertEqual(entry["commit"]["sequence"], sequence)
            self.assertEqual(entry["commit"]["state"], trace["initial"]["state"])
            self.assertEqual(entry["commit"]["derived"], trace["initial"]["derived"])
            self.assertEqual(entry["commit"]["dom"], trace["initial"]["dom"])
            self.assertEqual([event["kind"] for event in entry["events"]],
                             ["notify", "effect-enter", "show", "effect-exit"])

    def test_getter_declaration_permutations_preserve_abort_and_recovery(self):
        from itertools import permutations
        source = stabilization_case()
        lets = [entry for entry in source["declarations"] if entry["kind"] == "let"]
        getters = [entry for entry in source["declarations"] if entry["kind"] == "get"]
        expected = self.run_checked(source, [step("step", 0), step("step", 4)])
        for order in permutations(getters):
            candidate = {**source, "declarations": lets + list(order)}
            self.assertEqual(self.run_checked(candidate, [step("step", 0), step("step", 4)]), expected)

    def test_all_virtual_projection_regions_are_preserved_on_abort(self):
        source = prefix_case()
        source["observers"].append({"id": ".other", "source": source["observers"][0]["source"],
                                    "segments": [scalar("inverse="), read("inverse")]})
        trace = self.run_checked(source, [step("step", 4), step("step", 0)])
        committed, failed = trace["steps"]
        self.assertEqual(committed["commit"]["projections"][".other"], ["inverse=0.25"])
        self.assertEqual(failed["snapshot"]["projections"], committed["commit"]["projections"])
        self.assertEqual(len(failed["snapshot"]["projections"]), 2)

    def test_initialization_failure_has_no_rollback_target(self):
        for kind in ("let", "get"):
            source = prefix_case()
            source["declarations"].append(declaration("bad", kind, binary("/", number(1), number(0))))
            trace = self.run_checked(source, [step("step", 4)])
            self.assertEqual(trace["status"], "FAILED")
            self.assertIsNone(trace["initial"])

    def test_result_views_do_not_alias_other_commits_or_restored_snapshots(self):
        trace = self.run_checked(prefix_case(), [step("step", 0), step("noop", 7)])
        trace["initial"]["state"]["x"]["value"] = 999
        self.assertEqual(trace["steps"][0]["snapshot"]["state"]["x"]["value"], 2)
        self.assertEqual(trace["steps"][1]["commit"]["state"]["x"]["value"], 2)

    def test_checker_rejects_broken_rollback_commit_authority_and_cleanup(self):
        good = self.run_checked(effects_case(), [step("step", 0), step("step", 4)])
        mutants = []
        for field in ("state", "derived", "projections", "dom", "sequence"):
            mutant = copy.deepcopy(good)
            mutant["steps"][0]["snapshot"][field] = {} if field in ("state", "derived", "projections") else [] if field == "dom" else 99
            mutants.append(mutant)
        for resource, value in (("pendingWrites", ["trigger"]), ("pendingEffects", ["E3"]),
                                ("frames", [["step::n"]]), ("activeEffect", "E2"), ("tentativeCells", 1)):
            mutant = copy.deepcopy(good)
            mutant["steps"][0]["resources"][resource] = value
            mutants.append(mutant)
        mutant = copy.deepcopy(good)
        mutant["steps"][0]["status"] = "FAILED"
        mutants.append(mutant)
        mutant = copy.deepcopy(good)
        mutant["steps"][0]["commit"] = mutant["initial"]
        mutants.append(mutant)
        mutant = copy.deepcopy(good)
        mutant["steps"][0]["events"].append({"kind": "notify", "effect": "E3"})
        mutants.append(mutant)
        mutant = copy.deepcopy(good)
        mutant["steps"][1]["commit"]["sequence"] = 2
        mutants.append(mutant)
        for mutant in mutants:
            with self.assertRaises(AssertionError):
                check_trace(mutant)
        # Mutation of actual disposal, not only fabricated protocol output.
        with patch.object(_Episode, "dispose", lambda self: None):
            with self.assertRaises(AssertionError):
                check_trace(run_trace(effects_case(), [step("step", 0)], P2))
