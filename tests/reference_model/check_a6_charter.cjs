// Evidence bookkeeping only: this check neither runs the browser nor ratifies policy.
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {loadFixtures} = require('./episode_fixtures.cjs');

const spec = path.join(__dirname, '../../docs/spec/reactive-core-v1');
const read = (file) => fs.readFileSync(path.join(spec, file));
const pinned = {
  'vectors.json': '964a220479561c77ab1f428c570f64c8eb5a75fa10691cc81087672818c27e8f',
  'baseline-observations.json': '1aea86f83a8c525642b1d03ac5e8c821ec69660a3b05882a80edcc31e59852b5',
};
for (const [file, hash] of Object.entries(pinned)) {
  assert.equal(createHash('sha256').update(read(file)).digest('hex'), hash,
    file + ' differs from the charter evidence baseline');
}
const {vectors} = JSON.parse(read('vectors.json'));
const charter = JSON.parse(fs.readFileSync(process.argv[2] ||
  path.join(spec, 'a6-certification-charter.json')));

assert.equal(charter.schema_version, 1);
assert.equal(charter.kind, 'non-normative-certification-charter-review');
assert.equal(charter.source_main_sha, '7e776e79cb0df79f186c6df8ff9f7faee2e41b05');
assert.equal(charter.source_pr, 106);
assert.equal(charter.owner_approval_required, true);
assert.equal(charter.full_browser_core_v1, 'NO-GO');
assert.deepEqual(Object.keys(charter.decisions).sort(), ['A6a', 'A6b', 'A6c']);
for (const [id, decision] of Object.entries(charter.decisions)) {
  assert.equal(decision.approved, false, id);
  assert.equal(decision.selected_normative_option, null, id);
}
assert.equal(charter.candidate.approval, 'PENDING_OWNER');
assert.equal(charter.candidate.private_test_only, true);
assert.equal(charter.candidate.public_contract, false);
assert.equal(charter.candidate.runtime_raw_budget, 273000);
assert.equal(charter.candidate.runtime_raw_bytes_at_baseline, 272542);
assert.deepEqual(Object.keys(charter.rules).sort(),
  Array.from({length: 12}, (_, i) => 'R' + (i + 1)).sort());
for (const [id, row] of Object.entries(charter.rules)) {
  assert(['BOUNDED', 'PARTIAL', 'PENDING'].includes(row.readiness), id);
  assert(row.limit?.trim(), id + ' is missing its evidence boundary');
}

const ids = vectors.map(({id}) => id);
assert.deepEqual(Object.keys(charter.vector_classifications).sort(), [...ids].sort());
const fixtures = loadFixtures().filter(({id}) => ids.includes(id));
const input = JSON.stringify({policy: 'experimental-P3', programs: fixtures.map(({program, steps}) =>
  [program, steps.map(({action, args}) => ({action, args}))])});
const response = spawnSync('python3', [path.join(__dirname, 'run_episodes.py')],
  {input, encoding: 'utf8', timeout: 60000});
assert.equal(response.status, 0, response.error?.message || response.stderr);
const traces = JSON.parse(response.stdout);
assert.equal(traces.length, fixtures.length);
const models = new Map(fixtures.map(({id}, i) => [id, traces[i]]));
const privateRegressions = new Set(['V09', 'V10', 'V16', 'V21']);
const privateRejections = new Set(['V22', 'V23', 'V24']);
const counts = {};
for (const id of ids) {
  const row = charter.vector_classifications[id];
  const model = models.get(id);
  let expected;
  if (model) {
    if (model.validation === 'reject') {
      expected = 'independent-rejection';
    } else {
      assert.equal(model.validation, 'accept', id + ' is outside the oracle scope');
      expected = model.steps.some(({outcome}) => outcome === 'episode-error') ?
        'experimental-P3-policy-pending' : 'independent-positive';
    }
  } else if (privateRegressions.has(id)) {
    expected = 'private-regression-not-independent';
  } else if (privateRejections.has(id)) {
    expected = 'private-rejection-not-independent';
  }
  assert(expected, id + ' has no reviewed evidence classification');
  assert.equal(row.classification, expected, id);
  assert.equal(row.full_core, 'PENDING', id);
  assert.equal(row.policy, {V19: 'PENDING_A6a_A6c', V23: 'PENDING_A6b_GLOBAL'}[id] ??
    'not_selected', id);
  counts[expected] = (counts[expected] ?? 0) + 1;
}
console.log('PASS A6 charter evidence boundaries: ' + JSON.stringify(counts));
