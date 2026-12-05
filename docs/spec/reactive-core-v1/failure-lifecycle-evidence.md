# Independent private failure-lifecycle evidence

This is experimental **P3** evidence for the existing private strict scalar
profile, based on merged main `88fc366` including PR #107. It does not approve
A6a, A6b or A6c. Complete Browser Core v1 certification remains **NO-GO**.
The original 24 conformance vectors and historical expectations are unchanged.

## Audit of the inherited boundaries

| PR | Established boundary retained here |
| --- | --- |
| #97 | Private synchronous application fail-stop; retain the valid source-write prefix, clear pending deliveries, preserve the first fault, revoke later entry. Public recovery remains separate. |
| #98 | Fence asynchronous fetch publication after terminal failure and stop owned timers. This broader authority-only experiment is outside the independent scalar model. |
| #99 | Contain HTTP completion publication faults. Async completion is still outside this model. |
| #100 | Check evaluated arithmetic results for finiteness; V19 becomes an experimental P3 witness, with its historical pending-policy classification preserved. |
| #101 | Private import write authority is compiler checked. Imports are outside the independent root model. |
| #102 | Resolve cross-module action identity and certify markup in its lexical component scope. Cross-module/component lifetimes remain separate evidence. |
| #103 | Close the private strict scalar admission profile; checked scalar initialization and initial getters run inside the initialization episode. |
| #104 | Independent Python episode model and reviewed source-to-AST fixtures, including action/effect failure and later dispatch refusal; faulty initialization was explicitly unsupported. |
| #105 | Derived reads evaluate against current source state. Writes invalidate derived caches; deliver the admitted acyclic effects before final stabilization. Temporary invalid state can be repaired before it is read. |
| #106 | Test-only initialize/commit, notify, effect entry/exit and show observations. Logical commits and successful DOM publication revisions are distinct. |
| #107 | Non-normative bounded A6 review charter; no owner approval or language-wide policy selection. |

The audit inspected `bootstrapClientManifest`, `applyInitial`,
`executeClientAction`, `actionReadScope`, `assignClientPath`,
`flushRootSubscriptions`, `applyClientDerived`, `privateInvoke`,
`privateDeliverEffect` and the private diagnostic/observer hooks in
`src/browser_runtime_assets.cpp`. Initializers run in source order before the
root action API is installed. Initial getters run after source initialization.
The initialization hook requires a successful outer return. A fault during
source initialization can therefore leave `runAction` absent; a fault during
initial getter evaluation can leave it installed but revoked.

Final checked-getter stabilization precedes entry into DOM publication.
The model's existing phase name `publication` denotes snapshot computation,
including derived evaluation; it does not mean DOM writes began. These arithmetic
fault witnesses must have `publicationEntered=false`. An effect failure unwinds
with an error exit and prevents subsequent deliveries. Successful logical commits
occur after all delivery, stabilization and publication. None of those hooks is
a public observer contract.

## Independent source review

The new fixtures are separate from V01–V24. Their resolved ASTs in
`tests/reference_model/failure_fixtures.cjs` were transcribed from authored source,
with the following line crosswalk and arithmetic review. Source SHA-256 values
are literal pins in that file and checked before any compiler/browser execution.
The Python model consumes only the resolved AST and external entries; no compiler
AST, Runtime Plan, generated manifest, runtime scheduler or observed output is
used to calculate expected results. Independent means independent of production
execution and existing oracles; this report does not claim separate human reviewer
approval. Hashes detect drift and do not replace semantic source review.

All six sources have `jtml 2` on L1. The table accounts for declarations,
executable statements, inert wrappers, text and dispatch bindings. IDs are
explicit `main::` bindings; action parameters have distinct resolved identities.

| Source | Reviewed translation and authored observations |
| --- | --- |
| `lifecycle-init-scalar` | L2 seed=3; L3 bad=seed/0 faults; L4 later=9 must never initialize. L5–6 step writes seed=4. L7–8 page/box, L9 constant text, L10 Step dispatch. Initial commit absent, source prefix exactly seed=3. Two later UI/host entry attempts leave it unchanged. |
| `lifecycle-init-getter` | L2 seed=3; L3 good=seed*2; L4 bad=good/0. L5–10 action/UI as above. All source initialized, no initial commit. Even if good=6 is physically cached, there is no coherent committed derived snapshot. |
| `lifecycle-lazy-guards` | L2 enabled=true; L3 selected initializer evaluates 7, avoiding 1/0. L4 true OR avoids division; L5 false AND avoids division; L6 selected getter chooses safe. L7–9 action writes true then shows chosen=7. L10–11 wrappers, L12 ordered either/both/chosen projection, L13 Step. Initial and both commits are true/false/7 with no failure. |
| `lifecycle-action-prefix` | L2–4 x=2,y=0,later=7; L5–6 reciprocal=1/x,doubled=y*2. L7 numeric parameter; L8–12 ordered x=n,y=y+1,show doubled,y=1/x,later=99. L13–14 wrappers,L15 five ordered reads,L16 Good(4),L17 Fail(0). Good commits x=4,y=.25,later=99,reciprocal=.25,doubled=.5. Fail retains x=0,y=1.25,later=99 and shows 2.5; the failing RHS does not assign y. Good and Fail are then denied. Reload the same source into a fresh document and repeat the entire trace, including a successful initialization and sequence-1 commit. |
| `lifecycle-effect-prefix` | L2–5 trigger=0,divisor=2,seen=0,blocked=0; L6–7 quotient=1/divisor,twice=quotient*2. E1 L8–10 writes divisor=4 and shows fresh twice=.5. E2 L11–15 saves fresh quotient=.25, writes divisor=0, shows .25, then faults reading quotient. E3 L16–17 must never run. L18–19 root writes trigger=1. L20–21 wrappers,L22 divisor/seen/blocked/twice,L23 Step. Prefix ends divisor=0,seen=.25,blocked=0,trigger=1, with E1 ok/E2 error and no E3 notification/entry. |
| `lifecycle-final-chain` | L2–4 trigger=0,divisor=2,saved=0; L5–7 safe=trigger*2,quotient=1/divisor,chain=quotient*2. E1 L8–11 saves chain=1, shows 1, writes divisor=0 and exits successfully. L12–13 root writes trigger=1. L14–15 wrappers,L16 safe/chain/saved,L17 Step. Final stabilization faults after successful effect exit; source prefix trigger=1,divisor=0,saved=1; last successful DOM remains 0\|1\|0. |

The source-review unit check independently asserts the arithmetic/prefix values
above against Python output. Synthetic model tests move a fault through all five
positions in a four-write action, test both boot failure boundaries and verify
that a separate run starts at sequence 0 after an earlier failure. Comparator
negative controls reject fabricated initial commits, truncated source prefixes,
failed caches mislabeled coherent, changed boot DOM and admitted dispatch.

## Observed properties and counterexample search

`core_reference.cjs --lifecycle` compares six source-hashed fixtures across 25
phases, including two document generations for the recovery witness. It checks:

- Source state against the independent prefix, including absence of a failed
  initializer and all later declarations. Successful source/getter snapshots are
  compared with immutable model commits.
- Initialization/root/effect diagnostic invocation, first-fault preservation,
  zero pending writes, unchanged publication revision and no logical commit on
  failure or rejected dispatch. Checked arithmetic fails before DOM publication.
- Ordered typed shows, notifications, effect entry/exit outcomes, independent
  effect-body selections and actual console shows. Earlier shows/writes remain;
  later statements, effects and commits do not execute.
- Last successful DOM during delivery and after fault. A failed initialization
  has **no last successful DOM**: an early DOMContentLoaded listener captures the
  uninitialized template, and comparison checks it remains unchanged. This is a
  before/after observation, not an invented model commit or a claim that the
  template contains successfully rendered scalar values.
- Installed `runAction` returns false after failure. Where source initialization
  prevented API installation, absence is recorded and its return is **UNVERIFIED**.
  The existing `sendEvent` host entry and authored UI clicks are still attempted;
  all observations are drained afterward so extra writes/deliveries cannot hide.
- Reload after terminal action failure creates an ACTIVE instance with no fault,
  publication revision 0, initialization sequence 0, original coherent values,
  and a new successful sequence-1 action commit. The failed instance never resumes.

No new runtime execution defect was demonstrated by these combinations. No
production or private runtime correction was needed. An important counterexample
to **treating every exposed getter cache as a commit** is concrete: the failing
initial-getter witness leaves raw `good=6` while initialization has no commit.
Raw caches are retained only in `rawDiagnosticCaches`; failed `derived` is empty
and `cachesCoherent=false`. These flags describe the adapter's report, not a new
runtime cache-coherence guarantee. Failed derived values are never compared as
coherent committed values.

The adversarial search also retains all five earlier derived-timing witnesses:
invalid action/effect reads fail immediately, unresolved final arithmetic fails,
and repairs before a read/final stabilization can succeed. No expected result was
changed to turn an execution divergence into a match. Early harness attempts
exposed observation errors (using a rendered button name before initialization,
and conflating the model snapshot phase with DOM entry); these were adapter
errors, not runtime counterexamples.

## Remaining gaps and policy classification

| Classification | Exact remaining boundary |
| --- | --- |
| Admission-profile limitation | Independent lifecycle evidence is synchronous, single-root scalar only. Imports, components and their lifetime/reset ownership, collections, input bridges, fetch/async completion, routing/navigation and host execution remain outside the model. Broader private regression tests are separate evidence. |
| Instrumentation/provenance limitation | Initialization/root arithmetic can retain `site=null`; effect arithmetic attributes its effect declaration. Exact offending expression coordinates and original show-statement identity are not certified. |
| Unresolved A6 policy | P3 retention/terminal authority is explicitly selected only for this experiment. P1/P2 rollback/recovery alternatives, language-wide scalar/coercion/formatting and interpolation rules, and public failure API design require separate decisions. |
| Unobservable in this harness | No direct return exists for UI dispatch; the root API's return cannot be observed when boot never installed it. No successful DOM exists on failed boot. Failed cache coherence is not claimed. Arbitrary host callbacks, every paint, transient DOM operations and general observer atomicity are not certified by synchronous hooks/passive samples. |
| Recovery boundary | Fresh document initialization is demonstrated after an action-failed instance. This does not certify in-place reset/reuse, simultaneous same-document applications, component remount recovery, successful repair of a source that always faults at boot, or cross-navigation async cleanup. |

## Cost and verification

Runtime/compiler/admission sources are unchanged from `88fc366`. The private
runtime remains **272,542 raw / 52,097 deterministic gzip bytes**, SHA-256
`755fd345fc99711b79e1bbc1fc0e0af016193eb2a170a0374c72f9594ad81e8c`:
458 raw bytes below the unchanged 273,000-byte limit. All 14 generated default,
compatibility and debug fixture files compare byte-for-byte; both trees use the
same Release compiler because its source inputs are identical to merged main.
Public runtime remains 272,561 raw bytes. This is source-identity plus emitted
asset parity, not a claim of two independently rebuilt toolchains.

All 17 original independent model traces compare byte-for-byte with the merged
#107 evaluator. The charter check pins the unchanged 24-vector and historical
observation digests and continues to report V19 as pending policy. The charter
itself is retained as historical review evidence, not silently rewritten into
approval.

Run Python model/audit tests and Node comparator/source-review tests, then
`scripts/test_browser_local_runtime.sh` for all three real Chromium reports.
The required full local gate is `scripts/verify_all.sh`; the lifecycle suite is
part of it and of existing Ubuntu/macOS Release CI. CI retains all three JSON
reports. See the PR verification record for actual gate results, earlier failed
attempts, skipped checks and exact-head hosted CI status. Full local verification
and hosted CI remain distinct evidence. Recommend GO only for this focused
experimental evidence PR when both gates pass; normative A6 and complete Browser
Core certification remain NO-GO.
