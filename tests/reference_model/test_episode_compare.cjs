const assert = require('node:assert/strict');
const {test} = require('node:test');
const {comparePhase, typed} = require('./episode_compare.cjs');
const {loadFixtures, verifySource} = require('./episode_fixtures.cjs');

test('reviewed fixture digests and original scenario inventory', () => {
  const fixtures = loadFixtures();
  assert.equal(fixtures.filter(fixture => /^V/.test(fixture.id)).length, 17);
  assert.deepEqual(fixtures.filter(fixture => fixture.research).map(fixture => fixture.id),
    ['derived-action-read', 'derived-effect-read', 'derived-effect-repair', 'derived-final-fault', 'derived-repair']);
  const {source, digest} = fixtures.find(fixture => fixture.id === 'V19');
  assert.throws(() => verifySource(Buffer.concat([source, Buffer.from('\n')]), digest), /source bytes changed/);
});

test('comparator catches typed, ordered and passive trace differences', () => {
  const snapshot = {state: {x: typed(-0)}, derived: {}, dom: ['end']};
  const entry = id => ({kind: 'effect-enter', effect: id, scalar: typed(1)});
  const model = {outcome: 'commit', commit: snapshot, events: [entry('E1'), entry('E2')]};
  const actual = {...snapshot, csp: [], strict: true, life: {status: 'ACTIVE'}, errors: [],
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
    life: {status: 'ACTIVE'}, errors: [], bodyEntries: ['E1'], consoleShows: ['0'], observerErrors: [],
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
