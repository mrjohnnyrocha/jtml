// Literal oracles independently checked from the authored expressions. No JS eval.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {createRequire} = require('node:module');
const repo = path.resolve(__dirname, '../..');
const binary = process.env.JTML_BIN || path.join(repo, 'build/jtml');
const privateCompiler = process.env.JTML_CORE_PRIVATE_COMPILER || path.join(path.dirname(binary), 'jtml_browser_private_compiler');
assert(process.env.JTML_BENCH_BROWSER && process.env.JTML_BROWSER_BENCH_PLAYWRIGHT_ROOT, 'Real Chromium required');
const {chromium} = createRequire(path.join(process.env.JTML_BROWSER_BENCH_PLAYWRIGHT_ROOT, 'package.json'))('playwright');
const cases = [
  ['(condition ? 1 : 2) + x', [5, 6]],
  ['(condition ? 1 : 2) * x', [4, 8]],
  ['(condition ? 1 : 2) / x', [0.25, 0.5]],
  ['!(condition ? true : false)', [false, true]],
  ['(condition ? false : true) || condition', [true, true]],
  ['(condition ? false : true) ? 7 : 9', [9, 7]],
  ['(condition ? 1 : 2) + (condition ? 3 : 4)', [4, 6]],
  ['condition ? (condition ? 5 : 6) : (condition ? 7 : 8)', [5, 8]],
  ['((condition ? true : false) ? false : true) ? 11 : 13', [13, 11]],
  ['condition ? 5 : 1 / 0', [5, Infinity]],
  ['condition ? 1 / 0 : 7', [Infinity, 7]],
  ['(condition ? 1 : 2) / 0', [Infinity, Infinity]],
];
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'jtml-conditional-roundtrip-'));
let target;
const server = http.createServer((request, response) => {
  if (request.url === '/favicon.ico') return response.writeHead(204).end();
  const file = path.resolve(target, '.' + new URL(request.url, 'http://localhost').pathname);
  if (!file.startsWith(target + path.sep) || !fs.existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, {'Content-Security-Policy': "script-src 'self'; object-src 'none'; base-uri 'none'",
    'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'text/html'}).end(fs.readFileSync(file));
});
function build(name, source, privateMode = false, flags = []) {
  const input = path.join(work, name + '.jtml');
  target = path.join(work, name);
  fs.writeFileSync(input, 'jtml 2\n' + source);
  const result = spawnSync(privateMode ? privateCompiler : binary,
    privateMode ? [input, target] : ['build', input, '--target', 'browser', '--out', target, ...flags], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stdout + result.stderr);
}
(async () => {
  let browser;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    browser = await chromium.launch({executablePath: process.env.JTML_BENCH_BROWSER, headless: true});
    // Public arithmetic continues to allow Infinity. This task changes grouping only.
    for (const flags of [[], ['--compat'], ['--debug']]) {
      build('public' + (flags[0] || ''), 'let condition = true\nlet x = 4\n' +
        cases.map(([expr], i) => `get result${i} = ${expr}\n`).join('') +
        'get label = "value {((condition ? 1 : 2) + x)}!"\nwhen flip\n  condition = !condition\npage\n' +
        cases.map((_, i) => `  text result${i}\n`).join('') +
        '  text label\n  button "Flip" click flip\n', false, flags);
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
      for (const side of [0, 1, 0]) {
        const values = await page.evaluate(count => Array.from({length: count}, (_, i) => String(jtml.state['result' + i])), cases.length);
        assert.deepEqual(values, cases.map(([, expected]) => String(expected[side])));
        const text = await page.locator('main').textContent();
        assert(text.includes(side ? 'value 6!' : 'value 5!'), JSON.stringify({side, text}));
        await page.getByRole('button', {name: 'Flip', exact: true}).click();
      }
      assert.deepEqual(errors, []);
      await page.close();
      console.log('PASS public conditional values, interpolation and inactive branches', flags);
    }
    for (const [i, [expr, expected]] of cases.entries()) for (const side of [0, 1]) {
      if (!Number.isFinite(expected[side]) && typeof expected[side] !== 'boolean') continue;
      build(`private-${i}-${side}`, `let condition = ${side === 0}\nlet x = 4\nget result = ${expr}\npage\n  text result\n`, true);
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
      assert.equal(await page.evaluate(() => jtml.state.result), expected[side]);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('PASS private conditional values and inactive arithmetic faults');
    // Private P3 must diagnose the evaluated division, rather than silently return 1.
    // P3's terminal failure policy remains unchanged; no P2 recovery claim is made.
    build('private-fault', 'let condition = true\nlet divisor = 0\nget result = (condition ? 1 : 2) / divisor\npage\n  text result\n', true);
    const page = await browser.newPage();
    const fault = page.waitForEvent('pageerror', {timeout: 10000});
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
    assert.equal((await fault).message, 'Non-finite arithmetic result for /');
    const life = await page.evaluate(() => __jtml_test_failure());
    assert.equal(life.status, 'FAILED');
    assert.equal(life.fault.code, 'E_NON_FINITE_ARITHMETIC');
    assert.deepEqual(life.fault.invocation, {kind: 'initialization'});
    await page.close();
    console.log('PASS private evaluated arithmetic fault is not masked');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(work, {recursive: true, force: true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
