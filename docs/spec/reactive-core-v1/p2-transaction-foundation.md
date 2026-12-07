# Transactional root episodes: P2 foundation

P2 is the chosen architectural target for this work. The merged implementation
remains experimental P3. This PR adds an independently executable **P2 model**, an
ownership/design audit and measured feasibility evidence, **not a P2 browser
runtime**. Base: merged PR #108, `8a448bf`. Browser Core v1 certification remains
NO-GO. Historical A6 review documents and V01–V24 are retained unchanged; choosing
this architectural target does not retrospectively change their results.

## Exact modeled transitions

An initialized application has an immutable committed source map S, a complete
pure derived view D(S), all virtual text projections V(S), and logical sequence n.
Only explicit `experimental-P2` selects the new path. No default policy changes.
The existing `experimental-P3` evaluator path and its results are preserved.

1. ACTIVE admits one synchronous root episode, taking the committed state as its
   base. Create a private working copy W, an empty write set, a separate invocation
   frame and a fresh declared-effect schedule. External numeric literal/read
   arguments are evaluated before the new parameter bindings exist.
2. Assignments and effect writes modify W. Same-value persistent writes still
   select notifications. Parameters occupy separate frames, never source cells.
   Getter reads substitute pure formulas against current W under declaration
   ownership; they cannot inherit an action parameter's scope.
3. Deliver the admitted acyclic effects in independently defined dependency/source
   order. Notifications, shows and effect entry/exit observations are historical
   events, delivered as the episode runs. They are **not undone**, and rollback
   emits no compensating notifications or shows.
4. After delivery, calculate **all** getters and **all** virtual projections into
   an immutable candidate. No part of this candidate is published during its
   calculation. Success replaces S/D/V together and emits exactly one logical
   commit n+1, including parameter-only or same-value episodes with unchanged DOM.
5. A recoverable checked scalar fault during the action, an effect or final
   stabilization abandons W and all remaining deliveries. An active effect emits
   its error exit. Preserve the earlier event history; retain precisely the last
   committed S/D/V and sequence n. The result is `episode-abort`, with a diagnostic
   and coherent restored snapshot, **no commit**, and ACTIVE dispatch authority.
6. Dispose tentative cells, write-set entries, remaining effect records and frames
   before a subsequent root entry. The next valid action starts from the previous
   commit with a fresh schedule and commits n+1. A failure diagnostic is episode
   history, not an application-wide terminal authority flag.

Initialization is a separate boundary: without a successful initial commit there
is no rollback target. A checked boot fault leaves initialization FAILED and
rejects subsequent entries. This foundation does not define boot repair, in-place
reset, arbitrary host exceptions, out-of-memory recovery, async cancellation or
concurrent/reentrant host entry. Schema/model-limit failures propagate explicitly;
they are not converted into successful P2 recovery.

## Independent operational evidence

`tests/reference_model/p2.py` consumes the existing independently authored semantic
AST validator and pure scalar evaluator. It imports no production code, generated
plans, browser observations or historical expected outputs. Its transaction path
is separate from P3. `p2_fixtures.py` contains newly authored synthetic resolved
ASTs, not compiler-translated JTML. Their numeric expectations in `test_p2.py` were
calculated from the authored operations. The report hashes canonical AST + entry
bytes; those hashes detect drift, not source-to-AST equivalence or human approval.

The P2 model uses immutable committed maps and tuples and disposable per-episode
state. It has **no derived cache**: coherent restored derived values follow from
pure substitution/retaining the complete committed view. It owns declared effect
records, not browser callback functions. Resource observations enumerate actual
remaining model containers after disposal, rather than inventing browser cleanup
observations. Runtime cache/callback/frame restoration is still unverified.

| Required property | Independent witness |
| --- | --- |
| Exactly one coherent successful commit | Ordered root writes/getter reads, same-value notifications and two commits with identical source/derived/projections; parameter-only actions still advance the logical sequence. |
| Restore last committed persistent state | Good(4), Fail(0), Good(2): failure's tentative x=0,sum=1.25 is discarded; restore x=4,sum=.25, not the initial x=2,sum=0. Recovery commits x=2,sum=.5. |
| No failed commit or new virtual DOM | Abort snapshots equal the prior source, derived, sequence and every projection region. Tests reject a fabricated failed commit, wrong sequence and changed projection map. This is virtual projection evidence, not real-DOM rollback evidence. |
| Historical shows/notifications survive | An earlier E1 show of .25 remains when E2 faults. The earlier successful notification/entry/exit also remains. The action-prefix show values 1.25 and 0 remain despite state rollback. |
| Later effects cancelled | E1 writes delivered/divisor, E2 faults, and E3 never enters or notifies. The next valid episode runs a new E1/E2/E3 schedule exactly once. |
| Coherent derived state after rollback | A final stabilization fault after a successful effect exit restores chain=1,quotient=.5,safe=0; a later valid action gives chain=.5,quotient=.25,safe=2. All six getter declaration permutations produce identical traces. |
| ACTIVE after recoverable failure | Both action and effect abort records retain ACTIVE; a mutant terminal status is rejected. Boot failure remains separately FAILED. |
| Subsequent valid action succeeds | Root-prefix, effect-prefix and final-stabilization witnesses recover from the last commit and advance only the successful commit count. |
| No accumulated episode resources | 100 Fail/Noop pairs followed by Good: failures always show 1 and 0, noops deliver no old effects, the final action notifies once and commits sequence 101. Disposed write/schedule/frame containers are empty; parameter assignment followed by failure does not alter getter ownership. |

Separate runs repeat effect and final-stabilization failure 100 times each before
a successful recovery, without accumulating effect writes. Additional witnesses move a fault through all five positions in a four-write
sequence, preserve Boolean/string cells and signed zero, avoid an invalid lazy
branch, and verify that result views cannot mutate another commit/rollback view.
`p2_checks.py` separately checks the trace protocol; negative controls corrupt
source, derived, projection, sequence, authority, commit exclusion, later delivery
and each resource container. Disabling actual episode disposal also fails these
checks. Hand arithmetic/history assertions supplement this protocol checker;
protocol shape alone does not establish correct source semantics.

There are 15 new P2 test methods (41 Python tests total), plus six Node
comparator/provenance tests. `p2_report.py` records four model scenarios / 209
external episodes, including 103 aborts and 106 successful action commits. The
full gate writes `dist/core-reference/p2-model.json` with explicit
`productionP2Implemented=false` and `browserP2Verified=false`.
The original six-effect enumeration limit and closed scalar/text schema remain;
this is not complete S1 or general effect scheduling coverage.

## Runtime ownership audit

The inspected owner is `src/browser_runtime_assets.cpp`, specifically root action
entry, `assignClientPath`, `actionReadScope`, `applyClientDerived`,
`flushRootSubscriptions`, `applyClientState`, component mounting,
`privateInvoke`, `privateDeliverEffect` and the private observer/diagnostic hooks.

| State domain | Current owner / rollback obligation |
| --- | --- |
| Persistent source cells | Root `clientState` is mutated immediately. Restore values **and property presence**, preserving the identity of externally referenced maps, or route every read/write through a staged owner. Scalar copies are sufficient only for proved scalar-owned values. |
| Derived caches | The same map holds cached getters; writes delete them and final stabilization can fill only a prefix before throwing. Restore the complete last coherent cache with its presence information, or discard a private staged cache. Merely restoring source values leaves stale/missing caches. Derived plans themselves are immutable input. |
| Write set / notification eligibility | Global `clientWrites` selects same-value notifications and is cleared by subscription flush/failure. Each P2 episode must own its eligibility set; abort discards it without replaying prior notifications. Restore a saved baseline only if nonempty entry sets are intentionally admitted; otherwise assert a quiescent entry boundary. |
| Invocation frames | Root parameters temporarily occupy `clientState`; the current `finally` restores/deletes them before effects/publication. Preserve that unwind ordering for any checkpoint mechanism. Prefer separate owned frames so parameter changes never require persistent-cell rollback. |
| Effect scheduling state | Current scheduling uses a synchronous lexical loop over subscriptions plus the write set. An exception abandons the loop; a recovered action must start a new traversal with a fresh set. If a future queue/cursor is retained, it must be episode-owned too. An effect joins the outer episode and cannot commit or recover independently. |
| Render and component ownership | `applyClientState` updates text/attributes, captures/parameters and conditional templates; component creation can register scopes and instances before it faults. DOM nodes, instance registries, scopes, listeners, generation counters and teardown ownership are outside a root scalar map checkpoint. A committed DOM is not recreated safely by rerunning effects or generic rendering after an error. |
| Logical/publication counters | `privateCommit` advances at successful outer root return; `privateRevision` counts publication. Neither advances on an abort. An observer must see the candidate only after successful publication; external event history is not reversible counter/state. |
| Invocation/dispatch authority | `privateEpisode` gates reentry; P3 `privateFault` revokes the whole application and stops timers. P2 requires an episode-local diagnostic separate from terminal authority, correct final unwind and ACTIVE recovery only after restoration. Timer/fetch/component lifetime ownership is not solved by clearing this flag. |

A complete boundary therefore owns the tuple
`(source, cache, writes, frames, schedule, render/owners, counters, authority)`.
Copying fewer fields does not establish P2, even if a simple counter recovers.
The existing strict compiler admits more than the independent model: in
particular root conditional component creation can fail during publication.

## Concrete admitted-source counterexample

The private compiler accepts `p2-publication-boundary.jtml` (SHA-256
`8d16cbc40717fb401d49ed2ecd46c682461ff62213df33cb7435e4820d675ad8`).
The independently authored source is only 14 lines:

- L2 visible=false; L3–4 Reveal assigns true.
- L5–8 Card owns divisor=0 and getter invalid=1/divisor, projecting that getter.
- L9–11 page/box project visible before L12–13 conditionally mount Card.
- L14 binds the Reveal button.

Real Chromium, under strict HTTP script CSP and without injected failure or
runtime rewriting, observes initial visible=false, text `false`, no instances,
revision 0 and initialization only. Reveal changes the earlier text to `true`,
then Card's initial getter throws `E_NON_FINITE_ARITHMETIC` after publication
entry. The failed instance has divisor=0, source visible=true, revision 0,
zero successful commits and terminal P3 authority.

A deliberately incomplete **test-only negative control** then restores just the
original root map through `jtml.state`. Source becomes visible=false, but text
stays `true`, Card remains registered and dispatch still returns false. This is
not a P2 prototype or recovery adapter. It is a counterexample to root-map-only
P2 and to assuming that every admitted root failure happens before publication.
It also exposes a limitation of the current experimental P3 implementation:
committed-DOM preservation, as described in the proposed P3 alternative, is not
established for this admitted shape. The case lies outside #108's independently
verified root-only fixtures. Observing the changed DOM does not approve it as a
new P2/P3 semantic allowance. The older #108 arithmetic witnesses and their
last-successful-DOM expectations are unchanged.

`tests/browser/p2_feasibility.cjs` checks this boundary in the full local and hosted
browser gate and writes `dist/core-reference/p2-feasibility.json`. It does not
compare P3 execution with the P2 oracle or relabel P3 differences as P2 passes.

## Mechanism comparison and measured feasibility

| Mechanism | Effect writes / final stabilization | Cost and architectural risk |
| --- | --- | --- |
| Eager checkpoint + restore | Snapshot source/cache presence before parameters; effect writes use the same checkpoint. Restore after unwind if an action/effect/final getter faults. | O(S+D) copied scalar entries. Root-map identity can be retained, but component scopes/registries/DOM are not restored. Restoring source alone or recomputing after an incomplete restore is insufficient. |
| Undo journal | First mutation records previous value/presence; every effect write and cache invalidation/fill must participate. Replay in reverse after unwind. | O(distinct writes + touched caches) records, with interception at every mutator. Existing eager whole-cache eviction can add O(D) journal work; a field skipped on either root/effect paths breaks rollback. DOM/lifecycle operations need their own reversible journal, including retained identity and failed teardown. |
| Copy-on-write overlay | Stage source writes and a derived cache; use base values until a staged write exists. Both effects and final evaluation read the overlay. Abort drops it. | O(W) source overlay entries plus cache/schedule/frame/projection storage. All readers must route through the overlay; existing global proxies/captures and borrowed scope references cannot silently continue reading the base map. It does not itself make DOM publication atomic. |
| Fully owned staged episode | Stage source, caches, frames, delivery state and complete render/ownership changes. Validate before a single commit boundary; discard on failure. | Simplest complete ownership argument for a new root-only runtime. Initial implementation may copy O(S) scalar state rather than optimize COW. Publication activation, cleanup and unexpected publication errors still need a separately verified design. |

`p2_feasibility.cjs` measures exact UTF-8 bytes of **unexecuted, incomplete cost
sketches**, not a compiled candidate or a correctness claim:

| Fragment | Bytes |
| --- | ---: |
| Root map/write-set/diagnostic/counter checkpoint helper | 156 |
| In-place root map and saved metadata restoration helper | 270 |
| Illustrative entry/catch call sites | 131 |
| Total additive sketch | **557** |

Against 272,542 raw bytes, that specific additive sketch projects **273,099**,
99 bytes above the unchanged 273,000 cap. Even its 426-byte helpers alone leave
only 32 bytes before integration. It still lacks DOM/component restoration,
P2/P3 build selection, complete catch/authority flow, a recovery diagnostic
contract and rollback-failure handling. Sizes of a complete journal or staged
renderer are **not measured**, because neither is implemented.

This is **not a mathematical lower bound**, an actual emitted P2 runtime, or a
proof that every possible rewrite exceeds the budget. It demonstrates that this
straightforward additive route is over budget and incomplete; the source-only
Chromium witness independently demonstrates its ownership gap. No correct fitting
small patch is justified by this audit. Compressing a partial restore into the
remaining bytes would not establish P2. The byte limit is not increased or waived.

## Chosen design and stop boundary

Choose **fully owned staged episodes**, initially with a copied immutable scalar
base and private working map. Optimize source storage to COW only after equivalent
rollback/recovery evidence. This keeps first implementation correctness independent
of a complicated journal and avoids trying to undo observations already delivered.

The proposed next implementation is a **separately built test-only root P2
runtime**, selected by its own private compiler executable/asset emitter, not a
runtime flag that changes public behavior or replaces the P3 artifact:

1. Reuse compiler-owned Semantic IR/Runtime Plan services to admit a closed
   root-only profile. Reject components, conditional mounting, aliases/imported
   ownership, async/host bridges and other unowned mutable shapes before assets.
   No source scanner, dynamic evaluation or fallback to P3.
2. Emit a per-application owner with immutable committed source/cache/projection
   state, disposable episode working data, separate invocation frames, immutable
   plans/subscriptions and a private delivery schedule. External state access must
   use a coherent committed view; transient action/effect reads use the episode.
3. Evaluate all getter/projection values and prepare render changes before
   activation. The initial renderer should own a bounded inert projection region
   and preserve static action controls. A detached candidate and controlled
   activation boundary are preferable to generic template mutation. Atomic
   publication or a complete view undo mechanism, failed activation/cleanup and
   retained ownership must be demonstrated; staging values alone is insufficient.
4. On failure discard tentative ownership and all pending deliveries, retain the
   prior committed tuple, record the diagnostic/history and reopen dispatch only
   after cleanup. An inability to restore must fail closed; it cannot be reported
   as a recoverable P2 abort.
5. Keep a distinct P2 observer/comparison adapter. Check actual coherent rollback,
   authority, callback/frame cleanup, repeated failures and later successful
   dispatch against this Python model. Run all P3 suites alongside it. Measure the
   separately emitted artifact against the same 273,000-byte cap.

Extracting this closed evaluator/renderer and proving activation ownership is a
larger architectural change. Under the requested stop rule this PR therefore
contains **no P2 runtime prototype**. Actual browser source/cache rollback,
component/DOM ownership recovery, reentry, unexpected publication errors and
runtime callback/frame leak freedom remain implementation blockers. P3 remains
intact and independently testable. No public, compatibility or debug semantics
are altered and no P2 implementation/certification is inferred from model tests.

## Preservation and verification

All 31 original P3 model traces from merged #108 have a pinned exact-output digest
`684cd9a0bf46c78581bf672963a3e1ab01902ebd1281f06ef51409206d80d55b`.
The Node gate checks it, while the charter gate retains the original 24-vector
and historical observation hashes. P3 execution logic, runtime/compiler sources,
admission rules, existing fixtures and historical expectations are unchanged.

Private runtime stays **272,542 raw / 52,097 deterministic gzip bytes**, SHA-256
`755fd345fc99711b79e1bbc1fc0e0af016193eb2a170a0374c72f9594ad81e8c`.
There are 458 bytes under the unchanged cap. Public runtime remains 272,561 raw
bytes. Public/default, compatibility and debug fixture trees are checked for
byte parity using the unchanged compiler/runtime source inputs; this is not a
claim of independently rebuilt toolchains.

Run Python discovery/audit, the Node comparator/charter guards and
`scripts/test_browser_local_runtime.sh` for the P3 comparisons, model report and
Chromium feasibility probe. Existing CI artifact collection retains all JSON
reports. The full local gate uses CI-pinned Chromium/Playwright, mandatory clean
browser exits and the site compiler selected through `JTML_SITE_BIN`. Actual
full-gate and exact-head Ubuntu/macOS Release CI results, warnings and skips are
recorded in PR #109. Local and hosted verification are distinct evidence.

Recommendation: **GO for the model/design foundation only when its required
local and hosted gates pass; NO-GO for a P2 runtime implementation or Browser
Core v1 certification.** No merge is part of this task.
