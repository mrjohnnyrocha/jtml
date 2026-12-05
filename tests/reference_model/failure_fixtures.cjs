// Independently transcribed resolved ASTs, never compiler/manifests/oracle output.
// See failure-lifecycle-evidence.md for the source-line review crosswalk.
const n = value => ['literal', 'number', String(value)];
const b = value => ['literal', 'boolean', value];
const t = value => ['literal', 'string', value];
const r = id => ['read', id];
const op = (operator, left, right) => ['binary', operator, left, right];
const div = (left, right) => op('/', left, right);
const mul = (left, right) => op('*', left, right);
const d = (kind, line, id, expr) => ({kind, line, id, expr});
const letN = (line, id, value) => d('let', line, id, n(value));
const get = (line, id, expr) => d('get', line, id, expr);
const set = (line, id, expr) => [line, ['assign', id, expr]];
const show = (line, expr) => [line, ['show', expr]];
const action = (line, params, ...body) => ({line, id: 'step', params, body});
const effect = (line, id, ...body) => ({line, id, watch: 'trigger', body});
const step = (button = 'Step', ...args) => ({button, action: 'step', args});
const out = (...ids) => ids.flatMap((id, i) => i ? [t('|'), r(id)] : [r(id)]);
const invalid = div(n(1), n(0));
module.exports = [
  ['lifecycle-init-scalar', '53a92b68ad8511f0fccdd3d49756f7da73ebb252f13779f096445a57e787de8f', {
    declarations: [letN(2, 'seed', 3), d('let', 3, 'bad', div(r('seed'), n(0))), letN(4, 'later', 9)],
    actions: [action(5, [], set(6, 'seed', n(4)))],
    textLine: 9, text: [t('waiting')], steps: [step(), step()],
  }],
  ['lifecycle-init-getter', '5bdfa504d6ef268d99a421572cc3e1074df00e1d08c615c1c202b47a316a691f', {
    declarations: [letN(2, 'seed', 3), get(3, 'good', mul(r('seed'), n(2))), get(4, 'bad', div(r('good'), n(0)))],
    actions: [action(5, [], set(6, 'seed', n(4)))],
    textLine: 9, text: [t('waiting')], steps: [step(), step()],
  }],
  ['lifecycle-lazy-guards', 'a7d6055805883d47558873bd459e518db34af6880c04dc79363ada9321243296', {
    declarations: [d('let', 2, 'enabled', b(true)), d('let', 3, 'safe', ['select', b(true), n(7), invalid]),
      get(4, 'either', op('||', r('enabled'), op('>', invalid, n(0)))),
      get(5, 'both', op('&&', b(false), op('>', invalid, n(0)))),
      get(6, 'chosen', ['select', r('enabled'), r('safe'), invalid])],
    actions: [action(7, [], set(8, 'enabled', b(true)), show(9, r('chosen')))],
    textLine: 12, text: out('either', 'both', 'chosen'), steps: [step(), step()],
  }],
  ['lifecycle-action-prefix', 'b009b9ba4ae3cbe05b31cb45695a2128a82ee993ee9c04dcd1fc80221a769ba1', {
    declarations: [letN(2, 'x', 2), letN(3, 'y', 0), letN(4, 'later', 7),
      get(5, 'reciprocal', div(n(1), r('x'))), get(6, 'doubled', mul(r('y'), n(2)))],
    actions: [action(7, ['step::n'], set(8, 'x', r('step::n')), set(9, 'y', op('+', r('y'), n(1))),
      show(10, r('doubled')), set(11, 'y', div(n(1), r('x'))), set(12, 'later', n(99)))],
    textLine: 15, text: out('x', 'y', 'reciprocal', 'doubled', 'later'),
    steps: [step('Good', n(4)), step('Fail', n(0)), step('Good', n(4)), step('Fail', n(0))],
  }],
  ['lifecycle-effect-prefix', 'faaa7aa92e5fe9f22d98f75eea13d0a6d57eec5f9608f07b640ce3ab0ed49a05', {
    declarations: [letN(2, 'trigger', 0), letN(3, 'divisor', 2), letN(4, 'seen', 0), letN(5, 'blocked', 0),
      get(6, 'quotient', div(n(1), r('divisor'))), get(7, 'twice', mul(r('quotient'), n(2)))],
    effects: [effect(8, 'E1', set(9, 'divisor', n(4)), show(10, r('twice'))),
      effect(11, 'E2', set(12, 'seen', r('quotient')), set(13, 'divisor', n(0)),
        show(14, r('seen')), show(15, r('quotient'))), effect(16, 'E3', set(17, 'blocked', n(1)))],
    actions: [action(18, [], set(19, 'trigger', n(1)))],
    textLine: 22, text: out('divisor', 'seen', 'blocked', 'twice'), steps: [step(), step()],
  }],
  ['lifecycle-final-chain', '79226c387c53933463846081a1937f029aa1ae58cf35d5dc20920f89f4ae0149', {
    declarations: [letN(2, 'trigger', 0), letN(3, 'divisor', 2), letN(4, 'saved', 0),
      get(5, 'safe', mul(r('trigger'), n(2))), get(6, 'quotient', div(n(1), r('divisor'))),
      get(7, 'chain', mul(r('quotient'), n(2)))],
    effects: [effect(8, 'E1', set(9, 'saved', r('chain')), show(10, r('saved')), set(11, 'divisor', n(0)))],
    actions: [action(12, [], set(13, 'trigger', n(1)))],
    textLine: 16, text: out('safe', 'chain', 'saved'), steps: [step(), step()],
  }],
];
