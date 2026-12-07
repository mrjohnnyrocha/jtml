const assert = require('node:assert/strict');
const {test} = require('node:test');
const {comparePhase, typed} = require('./episode_compare.cjs');
const {loadFixtures, verifySource} = require('./episode_fixtures.cjs');

test('reviewed fixture digests and original scenario inventory', () => {
  const fixtures = loadFixtures();
  assert.equal(fixtures.filter(fixture => /^V/.test(fixture.id)).length, 17);
  assert.equal(fixtures.filter(fixture => fixture.lifecycle).length, 6);
  assert.deepEqual(fixtures.filter(fixture => fixture.freshReload).map(fixture => fixture.id), ['lifecycle-action-prefix']);
  assert.deepEqual(fixtures.filter(fixture => fixture.research).map(fixture => fixture.id),
    ['derived-action-read', 'derived-effect-read', 'derived-effect-repair', 'derived-final-fault', 'derived-repair']);
  const {source, digest} = fixtures.find(fixture => fixture.id === 'V19');
  assert.throws(() => verifySource(Buffer.concat([source, Buffer.from('\n')]), digest), /source bytes changed/);
});

test('comparator catches typed, ordered and passive trace differences', () => {
  const snapshot = {state: {x: typed(-0)}, derived: {}, dom: ['end']};
  const entry = id => ({kind: 'effect-enter', effect: id, scalar: typed(1)});
  const model = {outcome: 'commit', commit: snapshot, events: [entry('E1'), entry('E2')]};
  const actual = {...snapshot, csp: [], strict: true, life: {status: 'ACTIVE', fault: null}, errors: [],
    events: [entry('E2'), entry('E1')].map(event => ({...event, dom: ['start']})),
    state: {x: typed(0)}, passive: [['intermediate'], ['end']]};
  const result = comparePhase(model, actual, {dom: ['start']});
  for (const name of ['typed source', 'typed notification and effect lifecycle order', 'no observed intermediate passive DOM snapshot']) {
    assert.equal(result[name].status, 'DIVERGENCE', name);
  }
  assert.equal(result['settled DOM'].status, 'MATCH');
  assert.equal(result['general observer and paint atomicity'].status, 'UNVERIFIED');
  assert.notDeepEqual(typed(true), typed(1));
  assert.notDeepEqual(typed(Infinity), typed(null));
});

test('commit and lifecycle observations reject missing, duplicate and reordered boundaries', () => {
  const snapshot = {sequence: 1, state: {x: typed(1)}, derived: {twice: typed(2)}, dom: ['2']};
  const events = [
    {kind: 'notify', effect: 'E1', scalar: typed(1)},
    {kind: 'effect-enter', effect: 'E1', scalar: typed(1)},
    {kind: 'show', scalar: typed(-0), text: '0'},
    {kind: 'effect-exit', effect: 'E1', outcome: 'ok'}
  ];
  const commit = {kind: 'commit', ...snapshot};
  const model = {outcome: 'commit', commit: snapshot, events};
  const actual = {...snapshot, lifecycle: [commit], csp: [], strict: true,
    boundaries: [...events.map(event => event.kind), 'commit'],
    life: {status: 'ACTIVE', fault: null}, errors: [], bodyEntries: ['E1'], consoleShows: ['0'], observerErrors: [],
    events: events.map(event => ({...event, dom: ['old']})), passive: [['2']]};
  const compare = value => comparePhase(model, value, {dom: ['old']});
  assert.equal(Object.values(compare(actual)).some(check => check.status === 'DIVERGENCE'), false);
  for (const lifecycle of [[], [commit, commit], [{...commit, sequence: 2}], [{...commit, derived: {twice: typed(3)}}]])
    assert.equal(compare({...actual, lifecycle})['logical commit boundary and coherent snapshot'].status, 'DIVERGENCE');
  for (const altered of [actual.events.slice(1), [...actual.events, actual.events[0]],
    [...actual.events].reverse(), actual.events.map(event => event.kind === 'effect-exit' ? {...event, outcome: 'error'} : event),
    actual.events.map(event => event.kind === 'show' ? {...event, scalar: typed(0)} : event)])
    assert.equal(compare({...actual, events: altered})['typed notification and effect lifecycle order'].status, 'DIVERGENCE');
  for (const boundaries of [['commit', ...events.map(event => event.kind)],
    [...events.map(event => event.kind), 'commit', 'show']])
    assert.equal(compare({...actual, boundaries})['logical commit follows full delivery trace'].status, 'DIVERGENCE');
  const failedModel = {outcome: 'dispatch-rejected', lastCommit: snapshot, events: []};
  const failed = {...actual, life: {status: 'FAILED', revision: 1, pendingWrites: [], fault: {}},
    partial: {x: typed(1)}, events: [], lifecycle: [commit], passive: [], bodyEntries: [], consoleShows: []};
  const previous = {...failed, lifecycle: []};
  assert.equal(comparePhase(failedModel, failed, previous)['logical commit boundary and coherent snapshot'].status, 'DIVERGENCE');
});


test('boot failure compares prefix without inventing a committed derived snapshot', () => {
  const model = {outcome: 'initialization-error', phase: 'initialization', code: 'E_SCALAR_DOMAIN',
    failedPartial: {seed: typed(3)}, lastCommit: null, events: []};
  const actual = {csp: [], strict: true, life: {status: 'FAILED', revision: 0, pendingWrites: [],
    fault: {code: 'E_NON_FINITE_ARITHMETIC', failedInvocation: {kind: 'initialization'}, publicationEntered: false}},
    errors: ['fault'], dom: ['waiting'], bootDOM: ['waiting'], partial: {seed: typed(3)},
    derived: {}, cachesCoherent: false, dispatchAvailable: false, deniedProbe: 'unavailable',
    events: [], bodyEntries: [], consoleShows: [], observerErrors: [], lifecycle: [], boundaries: []};
  const compare = value => comparePhase(model, value, undefined, true);
  assert.equal(Object.values(compare(actual)).some(check => check.status === 'DIVERGENCE'), false);
  for (const [field, value, check] of [
    ['partial', {}, 'failed partial source'],
    ['derived', {good: typed(6)}, 'failed caches not labeled coherent'],
    ['cachesCoherent', true, 'failed cache coherence flag'],
    ['lifecycle', [{kind: 'initialize', sequence: 0}], 'logical commit boundary and coherent snapshot'],
    ['dom', ['published'], 'no boot DOM publication'],
    ['dispatchAvailable', true, 'no installed direct dispatch authority'],
  ]) assert.equal(compare({...actual, [field]: value})[check].status, 'DIVERGENCE');
  const previouslyCommitted = {...model, outcome: 'dispatch-rejected', lastCommit: {dom: ['waiting']}};
  assert.equal(comparePhase(previouslyCommitted, {...actual, passive: []}, {...actual, dom: ['waiting']})
    ['direct dispatch rejected after failure'].status, 'DIVERGENCE');
  const installed = {...actual, dispatchAvailable: true, deniedProbe: true};
  assert.equal(compare(installed)['direct dispatch rejected after failure'].status, 'DIVERGENCE');
});

test('lifecycle ASTs agree with source-reviewed arithmetic and failure prefixes', () => {
  const {spawnSync} = require('node:child_process');
  const path = require('node:path');
  const fixtures = loadFixtures().filter(fixture => fixture.lifecycle);
  const result = spawnSync('python3', [path.join(__dirname, 'run_episodes.py')], {
    encoding: 'utf8', input: JSON.stringify({policy: 'experimental-P3', programs: fixtures.map(({program, steps}) =>
      [program, steps.map(({action, args}) => ({action, args}))])}),
  });
  assert.equal(result.status, 0, result.stderr);
  const traces = Object.fromEntries(fixtures.map(({id}, i) => [id, JSON.parse(result.stdout)[i]]));
  const record = values => Object.fromEntries(Object.entries(values).map(([id, value]) => ['main::' + id, typed(value)]));
  for (const id of ['lifecycle-init-scalar', 'lifecycle-init-getter']) {
    const trace = traces[id];
    assert.equal(trace.validation, 'accept');
    assert.equal(trace.initial, null);
    assert.deepEqual(trace.initialFailure.failedPartial, record({seed: 3}));
    assert(trace.steps.every(step => step.outcome === 'dispatch-rejected' && step.lastCommit === null));
  }
  const action = traces['lifecycle-action-prefix'];
  assert.deepEqual(action.steps[0].commit.state, record({x: 4, y: 0.25, later: 99}));
  assert.deepEqual(action.steps[0].commit.derived, record({reciprocal: 0.25, doubled: 0.5}));
  assert.deepEqual(action.steps[1].failedPartial, record({x: 0, y: 1.25, later: 99}));
  assert.deepEqual(action.steps[1].events.filter(event => event.kind === 'show').map(event => event.text), ['2.5']);
  assert.deepEqual(action.steps.map(step => step.outcome), ['commit', 'episode-error', 'dispatch-rejected', 'dispatch-rejected']);
  const effects = traces['lifecycle-effect-prefix'].steps[0];
  assert.equal(effects.phase, 'E2');
  assert.deepEqual(effects.failedPartial, record({trigger: 1, divisor: 0, seen: 0.25, blocked: 0}));
  assert.deepEqual(effects.events.filter(event => event.kind === 'show').map(event => event.text), ['0.5', '0.25']);
  assert.deepEqual(effects.events.filter(event => event.kind === 'effect-enter').map(event => event.effect), ['E1', 'E2']);
  const final = traces['lifecycle-final-chain'].steps[0];
  assert.deepEqual(final.failedPartial, record({trigger: 1, divisor: 0, saved: 1}));
  assert.deepEqual(final.lastCommit.dom, ['0|1|0']);
  assert.deepEqual(final.events.filter(event => event.kind === 'effect-exit').map(event => event.outcome), ['ok']);
  const guarded = traces['lifecycle-lazy-guards'];
  assert.deepEqual(guarded.initial.derived, record({either: true, both: false, chosen: 7}));
  assert(guarded.steps.every(step => step.outcome === 'commit'));
});

test('all 31 merged #108 P3 traces retain their exact historical output', () => {
  const {spawnSync} = require('node:child_process');
  const path = require('node:path');
  const {createHash} = require('node:crypto');
  const fixtures = loadFixtures();
  assert.equal(fixtures.length, 31);
  const result = spawnSync('python3', [path.join(__dirname, 'run_episodes.py')], {
    encoding: 'utf8', input: JSON.stringify({policy: 'experimental-P3', programs: fixtures.map(({program, steps}) =>
      [program, steps.map(({action, args}) => ({action, args}))])}),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(createHash('sha256').update(result.stdout).digest('hex'),
    '684cd9a0bf46c78581bf672963a3e1ab01902ebd1281f06ef51409206d80d55b');
});
