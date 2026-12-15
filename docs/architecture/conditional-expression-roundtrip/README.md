# Conditional expression round-trip correction

## Scope and baseline

Independent branch from merged main `032fcb087a2dfce3e699f60d11f9e1357f65cd47`
(PR #109). PR #110 is neither modified nor merged. Original V01–V24 sources,
model fixtures and historical evidence are unchanged.

## Reproduction and compiler trace

Using the public compiler from the unmodified baseline:

```jtml
jtml 2
let condition = true
let x = 4
get answer = (condition ? 1 : 2) + x
get fault = (condition ? 1 : 2) / 0
page
  text answer
  text fault
```

`jtml build SOURCE --target browser --out OUTPUT` succeeds. The native/parser
AST's left operand is a Conditional, under Binary `+` / `/`. The generated HTML's
AST comments preserve this tree. Its manifest, however, contains:

```text
answer: (condition ? 1.000000000000000 : 2.000000000000000 + x)
fault:  (condition ? 1.000000000000000 : 2.000000000000000 / 0.000000000000000)
```

The public Chromium run returns **1 / 1** instead of **5 / Infinity**. Native
AST evaluation of the fault throws `Division by zero`, whereas evaluating the
regenerated expression returns 1. This is fault masking, independent of P2.

Trace:

1. Friendly lowering and the parser preserve the authored conditional subtree.
2. `expressionSource` wraps Binary, but originally omitted Conditional grouping.
3. `buildRuntimePlan` writes this text into derived bindings and action statements.
4. Expression services reparse it with `parseExpressionIr`; now the root is
   Conditional and arithmetic occurs only in its false branch. Private scalar
   admission also reparses these fields in `cli/browser_strict_scalar.cpp`.
5. Runtime Plan JSON and emitted JavaScript faithfully encode the **wrong** IR.
   Direct AST-to-IR construction and IR-to-JavaScript conditional emission already
   preserve grouping. They are controls, not the source of the defect.

The new Runtime Plan test compares the original parser-owned IR with the reparsed
binding IR, checks Binary `/` with a Conditional left child, checks a nested
conditional action operand, and compares emitted JavaScript for both trees.

## Fix and precedence argument

Wrap the complete Conditional source in `(` and `)`. JTML parses conditional
below logical, arithmetic and unary operators; postfix binds more tightly still.
Conditional is right-associative, and its condition parses as logical-or.
Therefore a nested conditional needs a delimiter both as an operator operand and
as another conditional's condition. Parenthesizing every conditional subtree
preserves all three child boundaries in every surrounding expression context.
This needs no precedence table, parser change, or admission relaxation.

The audit found the identical omission in the Classic and AST-driven Friendly
formatters. They receive the same correction. Top-level formatted conditionals
also acquire parentheses; the existing formatter spelling assertion is updated
for this intentional output change, and new independent tree checks verify both
formatters. No semantic expectation is relaxed.

## Regression oracles

`tests/test_expression_source.cpp` compares semantic tree fields recursively,
excluding source strings/spans, and evaluates both authored and regenerated ASTs
against literal, manually checked results. Expected values are never obtained
from the serializer. The matrix covers both Boolean conditions, `+`, `*`, `/`,
unary `!`, logical `||`, conditionals in operands and conditions, true/false
nested branches, conditional array/member bases, interpolated text, evaluated
division faults, and inactive arithmetic faults.

The fault-masking test was run before correction and failed with `Expected
division by zero`; the pre-fix browser matrix independently observed 1 instead
of Infinity for `(condition ? 1 : 2) / 0`. After correction the public backend
retains Infinity and the private scalar backend fails with its existing
`E_NON_FINITE_ARITHMETIC` lifecycle diagnostic.

`tests/browser/conditional_roundtrip.cjs` uses literal oracles in real Chromium:
public clean/compat/debug values across true/false/true updates; a compiled
interpolated getter; private scalar values on both sides; inactive faults; and
an evaluated fault with FAILED initialization authority. The test is mandatory
in the full gate and both CI operating systems.

## Related serializer audit and remaining limits

- `ConditionalExpressionStatementNode::toString` already groups its subtree.
- `expressionIrToJsExpression` groups conditional, binary and unary children;
  Runtime Plan JSON encodes children structurally. No matching omission found.
- Both AST formatters had the matching conditional defect; fixed here.
- This is not a proof of arbitrary expression serialization. Separate existing
  omissions remain: `expressionSource` does not group Range or Unary subtrees
  when used as postfix bases (e.g. `(1..3)[0]` becomes `1..3[0]`). The formatters'
  general Binary/Unary grouping also needs a separate precedence audit.
- Friendly `interpolateQuotedLiteral` concatenates embedded source without
  grouping the whole embedded expression. `"value {(condition ? 1 : 2) + x}!"`
  lowers to string addition before the final numeric addition; with true/4 the
  authored lowered AST returns `value 14!`. The regression explicitly authors
  `"value {((condition ? 1 : 2) + x)}!"`, whose original AST independently returns
  `value 5!`; the oracle remains 5/6 in every execution check.
- The public browser's direct-text expression evaluator separately renders
  even that explicitly grouped expression as `value 14!`. A compiled getter
  containing the same interpolation renders `value 5!`. This was reproduced
  during investigation and is left visible as a separate backend defect; the
  browser regression deliberately exercises the compiler-owned getter path.

These remaining boundaries are outside the conditional subtree correction.
No claim of complete serialization, interpolation, or browser parity is made.

## Compatibility and follow-up

Public arithmetic policy is unchanged (including Infinity); native division
faults remain faults. Private P3 finite arithmetic, admission, terminal failure,
publication behavior and lifecycle remain unchanged. The correction exposes
previously masked faults, so an incorrectly accepted/executed program may now
fail or return its authored value. No P2 backend is introduced and no recovery
or production readiness claim is inferred.

After integration, PR #110 must be rebased and given P2 regressions for this same
nested-conditional matrix, selected arithmetic faults, discarded tentative
state/projection/sequence, inactive branches, and a subsequent valid activation
that recovers from the unchanged committed state. P3 terminal-failure evidence
here cannot substitute for P2 recoverable-failure evidence.

## Verification

Local and exact-head hosted results are recorded in the focused PR. Require the
complete local gate, no hidden skips, and Ubuntu/macOS Release CI on the exact
PR head before integration. Do not merge as part of this task. Repository-wide
production and P2 readiness remain NO-GO.
