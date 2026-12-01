# Private logical commit and notification observations

This experiment closes selected observation gaps left by PRs #104–#105. It does
not select or ratify A6a, A6b or A6c. Browser Core v1 remains **NO-GO**.
The original 24 vectors and their expectations are unchanged.

## Assessment and boundary

Merged main can expose settled source/getter values, console text, effect-body
selection, passive DOM samples and the private P3 fault diagnostic. Its
`privateRevision` counts successful synchronous publications, not logical
commits. Those observations cannot independently establish a commit count or
notification/exit ordering. Successful final DOM alone is insufficient.

The strict scalar test runtime now captures an optional test observer installed
before initialization. No public asset emits it, and the authority-only private
runtime disables it. The observer receives these synchronous events:

| Event | Exact observation boundary |
| --- | --- |
| `initialize`, sequence 0 | Successful outer initialization return; not an external-action commit. |
| `commit`, increasing sequence | Successful `true` return from the outer root action, after the effect cascade, final getter stabilization and DOM publication. Nested calls do not commit separately. |
| `notify` | An eligible root subscription is selected for delivery, including a same-value write. This is the runtime's subscription delivery, not a claim about a browser event or every source assignment. |
| `effect-enter` / `effect-exit` | Immediately around that delivery; exit reports `ok` or `error`, including unwinding a throwing effect. |
| `show` | Evaluated scalar and rendered text immediately before the existing console call. |

A separate logical sequence counts successful outer root returns, including
parameter-only actions. It does not derive its value from `privateRevision` or
DOM mutations. A throw or rejected entry emits no commit. The test callback is
trusted read-only instrumentation: it must neither mutate the application nor
throw. The browser adapter catches and records its own observation errors;
any such error fails comparison. Arbitrary host callbacks are not admitted by
this certification.

## Independent evidence

The Python evaluator and its scheduler are unchanged. Expected traces come from
its reviewed resolved ASTs, not from production scheduling, generated assets or
browser output. The browser adapter maps physical effect addresses to those
reviewed identities; it does not calculate expected order from runtime metadata.
It records typed values (including signed zero), source/getter snapshots and DOM
at commit hooks, DOM at show/notification/entry/exit hooks, and passive DOM
samples. Independent effect-body access and actual console calls must agree
with the hook trace. A direct API call after failure must return `false`; its
observations are captured before comparison, alongside the subsequent UI click.

The same adapter against the saved merged-main compiler reports missing logical
and notification/exit observations. This establishes an instrumentation gap,
not a newly discovered execution-order defect. With the candidate runtime:

- `commit-noop` changes only a parameter frame twice. Source `x=1`, getter
  `doubled=2` and DOM `1|2` remain unchanged; each click emits exactly one commit,
  sequences 1 and 2, and no effect or show events.
- V07 emits notification, entry and successful exit on each same-value write.
- `typed-order` matches the model's E2, E1, E3 delivery order, typed show values
  and exits. Effect body selections and console text independently match.
- V19 and `failure-prefix` emit zero commits on failure or rejected later
  entries. Earlier writes and shows remain, the last successful DOM/revision
  remains, the first diagnostic is retained, and direct dispatch returns false.
- All five derived-timing witnesses match: repaired intermediate state can
  stabilize; genuine invalid reads/final unresolved arithmetic still fail.
- Comparator negative controls reject missing/duplicate commits, wrong sequence
  or getter snapshots, missing/duplicate/reversed deliveries, incorrect exit
  outcomes and signed-zero corruption.

Successful commit hooks must expose the model's complete typed source/getter
snapshot and final DOM. During shows and effect delivery the prior committed
DOM must remain. Changed passive samples must show the final projection.
An episode without a passive callback supplies no passive evidence; it is
explicitly **UNVERIFIED** at that boundary rather than counted as a pass.

## Cost and limits

The strict runtime grows from 271,461 to 272,542 raw bytes, and from 51,800 to
52,097 deterministic gzip bytes: +1,081 / +297, leaving 458 raw bytes under the
273,000 cap. Public production remains 272,561 / 51,639; default, compatibility
and debug fixture trees compare byte-for-byte against merged main. No compiler
admission, Runtime Plan schema or public lifecycle behavior changes.

This certifies the selected synchronous root scalar fixtures only. Hooks and
MutationObserver samples do not establish arbitrary observer/paint atomicity,
general glitch freedom, per-DOM-operation atomicity or rollback. Partial derived
caches after failure and original show-statement identity remain unverified.
Imports, components, async completion, faulty initialization and navigation are
outside this model comparison; existing private lifecycle regressions remain
separate evidence. A public notification API or general host-observer contract
would require a separate policy decision.

Run `scripts/test_browser_local_runtime.sh` with the existing private compiler,
Playwright and real Chromium environment. It runs both ordinary and research
comparisons; their typed reports are retained as `dist/core-reference/results.json`
and `research.json` by local/hosted verification.
