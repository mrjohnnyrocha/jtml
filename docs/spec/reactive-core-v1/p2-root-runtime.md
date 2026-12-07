# First executable private P2 root runtime

Base: merged #109, `032fcb0`. This is a separately built **test-only P2 vertical
slice**, not a change to the public browser backend, a replacement for P3, or
Browser Core v1 certification. A6a/A6b/A6c are not silently ratified. P2 remains
the architectural target; evidence below concerns the explicitly closed subset.

## Admission and selection

Build with `JTML_BUILD_TESTS=ON`, then select it explicitly:

```sh
./build/jtml_browser_p2_compiler source.jtml output-directory
```

Only that executable links `jtml_browser_p2_backend`. Public/P3 compiler services
and runtime emitters are unchanged. Normal `jtml build` has no new switch, mode
selection, fallback, or P2 dependency. Tests-off builds do not build this backend.
Its four assets are `index.html`, `jtml-runtime.js`, `app.js`, and an inert
`components/index.js`. The browser mode is explicitly `private-p2`, test-only.

Admitted source:

- One Friendly JTML 2 root module and exactly one `page`.
- Source-ordered mutable scalar `let` cells and acyclic root getters. Kinds are
  invariant finite binary64 numbers, Booleans and plain unescaped printable ASCII
  strings. Numeric literals are safe integers; checked arithmetic may produce
  finite fractions. Existing strict-scalar expression/type admission is reused.
- Pure resolved reads, numeric negation, Boolean not/guards, same-kind ternaries,
  homogeneous arithmetic/equality and numeric ordering. Arithmetic is checked at
  each evaluated operation; lazy arms are not evaluated. Text joins must satisfy
  the inherited checked projection rule.
- Synchronous root actions with numeric parameters: scalar assignments, Boolean
  branches and `show`. Existing acyclic, source/dependency-ordered root effects.
- Inert `main/div/span/p/h1/h2` text structure with literal class/type attributes.
  Direct page buttons have literal labels and named authored root actions, exact
  arity and numeric literal/resolved-read arguments. They follow all projections;
  nested/interleaved controls and non-button control types reject.

Components (including dormant/unused definitions), imports/exports, collections,
loops, async, fetch/store/host bridges, routing, rendered conditionals, input,
reactive attributes, raw/style markup, dynamic button labels, immutable/explicitly
annotated declarations and other unproved shapes reject before writing assets.
A rejection also preserves a previously complete output tree byte-for-byte.

The private driver uses the ordinary parse/semantic/project/lowering/ownership
services. The emitter consumes retained AST nodes, Runtime Plan statements and
existing Expression IR. It emits static JavaScript functions for each initializer,
getter, action, branch and text projection. **There is no second JTML parser,
runtime source interpreter, eval/new Function, or translation of Python model
code into the application.** Subscription order is supplied by the compiler's
existing root-effect dependency proof. Source diagnostics retain original
file/line/column at the enclosing declaration/statement; exact operator spans are
not newly claimed.

## Transaction ownership

The runtime retains one frozen committed tuple: logical sequence, source cells,
complete derived values and complete text projection values. `jtml.state` exposes
only that coherent committed view, even during shows/effect delivery. Its source,
derived and projection objects are frozen. Plans/functions and static controls
are application-owned; tentative execution is not exposed through a mutable API.

An accepted external root entry creates a new working scalar map, write set,
pending effect list and separate parameter frame. Compiler-emitted assignments
write the frame when a parameter shadows a source name, otherwise the working
map. Getter functions read current working cells under their declaration scope,
never a caller's parameter frame. There is no mutable derived cache to repair:
all getters are recomputed and frozen in the candidate before publication.

Effects join the outer episode, use the same working map, and execute once in the
compiler-certified order when their watched source was written, including
same-value writes. Delivered notifications, entry/exit outcomes and console shows
remain historical observations. A fault cancels later effects; nothing is retried
or compensated automatically. All getters and every projection are evaluated
before native activation. Only a successful activation replaces the committed
pointer and produces exactly one logical commit, including parameter-only and
same-projection episodes.

A checked arithmetic `ScalarFault` during action/effect/stabilization discards
all tentative cells, writes and remaining effects. It emits an abort diagnostic,
preserves the committed tuple and DOM, leaves ACTIVE authority, and permits the
next explicit valid action from that tuple. Root frames unwind in `finally`;
episode-owned resources are cleared and the entry lock is released before return.
Every settled comparison checks zero remaining resources. No per-episode browser
callbacks/listeners are installed; the single static control delegate is retained.

Unknown actions, generated effect addresses, invalid arity, non-number/non-finite
arguments and invalid action-name types are denied without entry or commit.
Reentry while an episode is active is denied. A failed initialization has no prior
commit: it remains FAILED with no coherent snapshot. Unexpected non-scalar errors
fail closed instead of being mislabeled as recoverable arithmetic failures.

## Actual publication boundary

All changing inert text belongs to one native region, `__jtml_p2_view`. Static
buttons live in a separate control region and keep their identities/focus. The
runtime builds a complete detached native subtree without changing the displayed
one. Source markup cannot create custom elements, scripts, listeners or embedded
lifecycle owners in that subtree.

Success uses **one** `replaceChildren(fragment)` on the owned region. The frozen
committed pointer changes immediately after that call returns and before commit
observation. This is a defined synchronous activation boundary, **not** an
assertion that staging values alone makes every browser observer atomic.

An activation exception is never a recoverable scalar P2 abort. Before activation,
the runtime saves all old owned nodes and comparison clones. On failure it restores
the original nodes through a captured native replacement intrinsic, checks node
identity/content/order and region connection, keeps the old committed tuple and
sequence, clears resources, reports `E_P2_PUBLICATION` with `restored=true`, and
closes dispatch until fresh initialization. Static controls/delegation are not
modified. If restoration cannot be verified it reports `restored=false` and
remains terminal; that is not successful P2 recovery or a commit.

The ownership argument and tests assume trusted native DOM intrinsics captured
at startup and exclusively owned inert view nodes. Arbitrary host code replacing
those intrinsics, moving the root, mutating saved nodes, resource exhaustion or
platform failure are not certified. A false restoration result is a NO-GO for
that execution/environment; no stronger guarantee is inferred from this slice.

Real Chromium checks the following boundaries:

| Observation | Evidence / limit |
| --- | --- |
| Shows and effect delivery | Each sees the previous committed projection, while compiled getters read working state. API reentry is denied. |
| Successful MutationObserver delivery | Exactly one owned-region child-list mutation; no incremental visible descendant mutations. Callbacks see the complete new projection and new committed sequence. Four separately compiled text nodes exercise a multi-node candidate. |
| Scalar abort | Zero mutations in the owned region, no commit, unchanged coherent DOM/state/getters/sequence, ACTIVE authority and clean episode resources. |
| Activation throws before native mutation | Old node identity/content/control identity retained, no commit, terminal publication error, no recoverable abort. |
| Activation calls native replacement then throws | The controlled synchronous hook observes tentative new DOM while the committed pointer is still old. The original subtree and controls are restored before return, no commit occurs, and further dispatch is denied. Reentry from this hook returns false. |
| MutationObserver after reverted activation | Callbacks see the restored old projection and sequence. Records still contain added nodes from the attempted projection and subsequent restoration. **Mutation-record history and arbitrary synchronous host observation are not atomic.** The test deliberately asserts that attempted-node evidence remains visible. |

Thus the claim is coherent commit/settled callback observation, zero DOM mutation
for scalar aborts, and complete checked owned-region restoration for the tested
activation exceptions. It is not paint-level, arbitrary-host, mutation-record,
input/component lifecycle or general DOM transactional certification. The #109
component-publication counterexample remains an explicit P3 limitation; P2 rejects
that shape rather than borrowing its incomplete ownership or changing P3 policy.

## Independent Python / Chromium comparisons

`p2_browser_fixtures.cjs` reuses the unchanged 26 accepted source/AST witnesses
from the historical independent root corpus, selecting the existing explicit
Python P2 policy. It adds four separately authored source-hashed fixtures. Their
ASTs are manually specified independently of compiler output:

| New source | Source-to-AST / arithmetic crosswalk |
| --- | --- |
| `action.jtml` | L2–5 x=2,sum=0,inverse=1/x,double=x*2; E1 L6–7 shows inverse. Step L8–13 writes sum+1,x=n, shows sum/double, then assigns sum=1/x. Noop L14–15 changes only a parameter. L16–18 page/box/project four ordered reads; L19–21 Good(4), Fail(0), Noop(7). Good commits x=4,sum=.25; Fail retains historical shows 1.25/0 but restores that commit; another Good and Noop commit correctly. |
| `effects.jtml` | L2–6 trigger/divisor/delivered/blocked/quotient. E1 L7–10 increments delivered, shows quotient, writes divisor=trigger; E2 L11–12 reads quotient; E3 L13–14 increments blocked. Root L15–16 sets trigger=n. L17–21 markup and Good/Fail. Fail after Good retains E1's .25 show, stops at E2 and cancels E3; all effect writes roll back. |
| `stabilization.jtml` | L2–7 divisor/trigger/count and quotient/chain/safe. E1 L8–11 increments count, writes divisor and shows count; root L12–13 sets trigger=n. L14–18 markup/controls. Fail completes E1 successfully then fails final getters, preserving the prior coherent chain/safe and all source values. |
| `multi.jtml` | Same action/initializer/effect AST as action.jtml; L18–21 separately project x, separator/sum, inverse and double in four native text nodes in one observed region. L22–24 retain the static controls. The model's reviewed observer concatenates the same ordered scalar/literal segments. |

Literal SHA-256 pins check actual source bytes before compilation. Expectations
come only from the Python model, not compiler plans or browser results. Actual
compiler physical effect addresses are mapped to reviewed effect identities;
ordering and values come from the independent model. Independently intercepted
console shows must agree with the hook trace. A separately implemented comparator
checks typed source/derived values, every committed region, commit numbering,
error phase/source location, delivery order, resource cleanup and DOM boundaries.
Negative controls reject source/cache/projection/sequence corruption, missing or
duplicate commits, historical-event loss, dirty resources and visible failed writes.

The suite covers **34 cases / 514 phases**: original accepted witnesses, new
Good → Fail → Good cases, and 100-repeat failure runs for each new action/effect/
stabilization/multi-node source followed by a valid action. Same-value writes,
parameter-only commits, lazy guards, parameter shadowing, successful effect
repairs and boot failures are included. Separate API/rejection and publication
injection tests are not falsely represented as Python-modeled activation errors:
the model has virtual projections and no native DOM failure mechanism.

Closed-shape rejection tests cover components, imports, collections, rendered
conditions, host/fetch, async, routing, changing scalar kind, getter/effect cycles,
dynamic control labels and interleaved controls. Prior complete assets are
preserved on every rejected build. New report:
`dist/core-reference/p2-browser.json`, retained by existing CI artifact collection.

Number-to-text conversion uses JavaScript's scalar string conversion, as in the
existing browser slice. The independent model's numeric formatting evidence is
bounded to these witnesses; every finite binary64 formatting edge is not
certified. Source/derived arithmetic comparison is typed and exact for the
executed fixtures. General interpolation, Unicode/escaping and language-wide
coercion/formatting policy remain outside this PR's A6 claims.

## Size, preservation and verification

The separately emitted P2 runtime measures **7,838 raw / 2,854 deterministic gzip
bytes**, under the unchanged **273,000-byte** raw cap. Generated app.js contains
per-source compiler-emitted functions/data, not a second generic runtime or model
interpreter. The runtime budget assertion runs in the C++ backend and browser test.

A separately built archived `032fcb0` compiler and the candidate compiler emit
byte-identical default/compatibility/debug/P3 trees for the same source inputs:
**18 files** (14 public/compatibility/debug plus four P3 files). The reproducible
`scripts/check_p2_asset_parity.py` records sizes/hashes in `p2-parity.json` when
provided both compiler pairs. P3 remains **272,542 raw / 52,097 gzip bytes**;
public runtime remains **272,561 raw bytes**. No public/P3 runtime source or
browser build policy/dispatch code changes. Historical V01–V24, original fixtures,
P3 exact-trace SHA-256 guard and charter gates are retained unchanged. The P3 model
and P2 Python model from #109 are unchanged.

The full local/browser gate now runs this executable comparison and its negative
controls alongside every original P3 gate. Run the existing 41 Python tests,
eight Node comparator/provenance checks and full `scripts/verify_all.sh` with
mandatory clean browser exits and the pinned site compiler. Actual results,
warnings/skips and exact-head Ubuntu/macOS Release CI evidence are recorded in
PR #110; local and hosted evidence remain distinct.

Recommendation: **GO only for this explicitly selected, test-only root P2 slice
when the required gates pass.** Production/public P2, broader source shapes,
recoverable publication exceptions and complete Browser Core v1 certification
remain **NO-GO**. No A6 decision or merge is part of this task.
