# A6 bounded certification charter (review only)

**Decision requested:** approve, reject or revise each option separately for
the proposed private, test-only root scalar profile. This charter does not
ratify any option, add a public profile or change the language. Full Browser
Core v1 remains **NO-GO**. See the [machine-readable review matrix](a6-certification-charter.json)
and the [full decision alternatives](a6-decisions.md).

| Decision | Recommendation for review | Boundary |
| --- | --- | --- |
| A6a: scalar domain and coercion | S1, an explicit strict profile | The tested subset is narrower than S1. Keep native truthiness and existing public, compatibility and debug behavior. Number formatting, mixed kinds and broader string semantics require separate evidence. |
| A6b: interpolation and escaping | B1, delimit in the source and decode each literal segment once | V23 remains a rejection in the current strict compiler; it is not a language-wide ban on encoded braces. No parser or escaping changes in this PR. |
| A6c: failed publication and recovery | Review P3 first, only for the existing synchronous root scalar slice | Experimental evidence supports retaining the valid write prefix, publishing no successful commit or new DOM, and rejecting later entries until fresh initialization. This is not a rollback guarantee or an endorsement of P3 for the public language; P2 is a separate stronger contract. |

## What the evidence supports

The starting point is merged main `7e776e7` (PR #106). The
[independent episode comparison](episode-reference-evidence.md) and
[logical observation evidence](logical-observation-evidence.md) distinguish
model traces, compiler refusals and observations made by the private browser
adapter. Individual fixture outcomes do not certify every value, program or
observer in the proposed profile.

| Original vectors | Evidence status |
| --- | --- |
| V01–V08, V11, V17, V20 | 11 independent positive fixture comparisons |
| V12–V15, V18 | 5 independent rejection comparisons |
| V19 | Experimental P3 comparison only; A6a/A6c pending, no selected policy oracle |
| V09, V10, V16, V21 | Private regression evidence, not an independent model comparison |
| V22–V24 | Private rejection evidence, not an independent model comparison; V23 leaves global A6b unresolved |

The additional derived-timing witnesses and parameter-only commit witness
are not added to the 24-vector historical ledger. Claims concern reviewed,
admitted synchronous root scalar episodes. Imports, components, async,
navigation, boot faults, arbitrary host callbacks, every paint, general
glitch freedom and failed derived-cache coherence stay outside this claim.
An unobserved callback remains unverified. Logical commit hooks are test
instrumentation, not a proof of arbitrary observer atomicity.

## Verification and release boundary

Run `node tests/reference_model/check_a6_charter.cjs` to check the matrix
against the reviewed fixtures and independent model, preserve the two
historical catalogs and reject accidental policy promotion. The check is
also part of the CI reference-model step. It does not execute the browser
or substitute for the existing browser gate.

This change does not touch the runtime, compiler admission, model, original
fixtures, or public assets. The private runtime stays subject to its 273,000-byte
cap; 272,542 raw bytes is the recorded #106 evidence baseline, not a new
measurement by this charter. Existing default, compatibility and debug contracts
remain unchanged. Do not treat merging this review as owner approval of A6a,
A6b or A6c, or as a release decision.
