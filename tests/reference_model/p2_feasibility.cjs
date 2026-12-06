// Unexecuted cost sketches, not a P2 runtime or a complete patch. Measure exact
// additive UTF-8 bytes, with no minifier estimate or assumption of correctness.
const checkpoint = 'function beginRootTransaction(){return {state:{...clientState},writes:[...clientWrites],fault:privateFault,revision:privateRevision,commit:privateCommit};}\n';
const restore = 'function restoreRootTransaction(t){for(const k of Object.keys(clientState))delete clientState[k];Object.assign(clientState,t.state);clientWrites.clear();for(const k of t.writes)clientWrites.add(k);privateFault=t.fault;privateRevision=t.revision;privateCommit=t.commit;}\n';
// Illustrative insertion text only: retaining P3 also needs build selection,
// an outer-root boundary, success/abort control flow and publication ownership.
const integration = 'const transaction=outer&&invocation.kind==="root"?beginRootTransaction():null;\nif(transaction)restoreRootTransaction(transaction);\n';
function measure(runtime) {
  const fragments = Object.fromEntries(Object.entries({checkpoint, restore, integration})
    .map(([name, text]) => [name, Buffer.byteLength(text)]));
  const sketchBytes = Object.values(fragments).reduce((a, b) => a + b, 0);
  return {runtimeBytes: runtime.length, cap: 273000, headroom: 273000 - runtime.length,
    fragments, sketchBytes, additiveRawBytes: runtime.length + sketchBytes,
    overBudget: runtime.length + sketchBytes > 273000,
    completeP2: false, lowerBoundProof: false,
    missing: ['DOM and component ownership restoration', 'P2/P3 build selection and catch control flow',
      'recovery diagnostic contract', 'staged publication', 'unexpected rollback failure handling']};
}
module.exports = {measure};
