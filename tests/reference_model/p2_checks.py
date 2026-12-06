"""Protocol-level P2 checker, separate from evaluation and transaction execution.

These checks do not prove source/AST equivalence or real DOM atomicity. Arithmetic
and delivered-history expectations are separately hand asserted in test_p2.py.
"""


def check_trace(trace):
    assert trace["validation"] == "accept" and trace["policy"] == "experimental-P2"
    previous = trace["initial"]
    if previous is None:
        assert trace["status"] == "FAILED" and trace["initialFailure"]["phase"] == "initialization"
        for entry in trace["steps"]:
            assert entry == {"outcome": "dispatch-rejected", "status": "FAILED", "events": [], "snapshot": None}
        return
    assert trace["status"] == "ACTIVE" and previous["sequence"] == 0
    for entry in trace["steps"]:
        assert entry["status"] == "ACTIVE"
        assert entry["resources"] == {"tentativeCells": 0, "pendingWrites": [],
                                      "pendingEffects": [], "frames": [], "activeEffect": None}
        if entry["outcome"] == "commit":
            assert "snapshot" not in entry and "diagnostic" not in entry
            assert entry["commit"]["sequence"] == previous["sequence"] + 1
            previous = entry["commit"]
        else:
            assert entry["outcome"] == "episode-abort" and "commit" not in entry
            assert entry["diagnostic"]["code"] == "E_SCALAR_DOMAIN"
            assert entry["snapshot"] == previous
        # Balanced delivered effects, including an error exit on unwind. An error
        # exit must be the last historical delivery: pending effects are cancelled.
        active = None
        notification = None
        for index, event in enumerate(entry["events"]):
            kind = event["kind"]
            if kind == "notify":
                assert active is None and notification is None
                notification = event["effect"]
            elif kind == "effect-enter":
                assert active is None and notification == event["effect"]
                active, notification = notification, None
            elif kind == "effect-exit":
                assert active == event["effect"] and notification is None
                active = None
                assert event["outcome"] in ("ok", "error")
                if event["outcome"] == "error":
                    assert entry["outcome"] == "episode-abort" and index == len(entry["events"]) - 1
            else:
                assert kind == "show"
        assert active is None and notification is None
