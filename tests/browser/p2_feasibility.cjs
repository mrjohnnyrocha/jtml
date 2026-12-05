// P3 boundary experiment, not a P2 implementation/comparison. Authored source
// demonstrates a fallible publication after an earlier root text write.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const {createHash} = require('node:crypto');
const {createRequire} = require('node:module');
const {spawnSync} = require('node:child_process');
const {measure} = require('../reference_model/p2_feasibility.cjs');
const root = path.resolve(__dirname, '../..');
const compiler = process.env.JTML_CORE_PRIVATE_COMPILER;
const driver = process.env.JTML_BROWSER_BENCH_PLAYWRIGHT_ROOT;
assert(compiler && driver && process.env.JTML_BENCH_BROWSER, 'Private compiler and real Chromium required');
const {chromium} = createRequire(path.join(driver, 'package.json'))('playwright');
const source = path.join(root, 'tests/fixtures/core_reference/p2-publication-boundary.jtml');
const digest = createHash('sha256').update(fs.readFileSync(source)).digest('hex');
assert.equal(digest, '8d16cbc40717fb401d49ed2ecd46c682461ff62213df33cb7435e4820d675ad8');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'jtml-p2-feasibility-'));
const report = {scope: 'P3 publication ownership feasibility, not P2 browser certification', sourceSHA256: digest};
const csp = "script-src 'self'; object-src 'none'; base-uri 'none'";
const server = http.createServer((request, response) => {
  if (request.url === '/favicon.ico') return response.writeHead(204).end();
  const file = path.resolve(work, '.' + new URL(request.url, 'http://localhost').pathname);
  if (!file.startsWith(work + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile())
    return response.writeHead(404).end();
  response.writeHead(200, {'Content-Security-Policy': csp,
    'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'text/html'}).end(fs.readFileSync(file));
});
(async () => {
  const build = spawnSync(compiler, [source, work], {encoding: 'utf8'});
  assert.equal(build.status, 0, build.stderr);
  const runtime = fs.readFileSync(path.join(work, 'jtml-runtime.js'));
  report.size = measure(runtime);
  assert.equal(runtime.length, 272542);
  assert(runtime.length <= 273000);
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({executablePath: process.env.JTML_BENCH_BROWSER, headless: true});
  try {
    report.browser = browser.version();
    const page = await browser.newPage();
    const errors = [], network = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', request => network.push(request.url()));
    page.on('response', response => {if (!response.ok()) network.push(response.url());});
    await page.addInitScript(() => {
      window.boundaries = [];
      window.cspErrors = [];
      window.__jtml_test_observe = kind => boundaries.push(kind);
      document.addEventListener('securitypolicyviolation', event => cspErrors.push(event.effectiveDirective));
    });
    const response = await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    assert.equal(response.headers()['content-security-policy'], csp);
    const before = await page.evaluate(() => ({state: structuredClone(jtml.state),
      dom: document.querySelector('.before').textContent.trim(),
      components: jtml.getComponentInstances().map(instance => instance.component), life: __jtml_test_failure(),
      boundaries: boundaries.splice(0)}));
    assert.equal(before.dom, 'false');
    assert.deepEqual(before.components, []);
    assert.equal(before.life.status, 'ACTIVE');
    assert.deepEqual(before.boundaries, ['initialize']);
    const fault = page.waitForEvent('pageerror');
    await page.getByRole('button', {name: 'Reveal', exact: true}).click();
    await fault;
    const failed = await page.evaluate(() => ({state: structuredClone(jtml.state),
      dom: document.querySelector('.before').textContent.trim(),
      components: jtml.getComponentInstances().map(instance => instance.component), life: __jtml_test_failure(),
      boundaries: boundaries.splice(0), csp: cspErrors}));
    assert.equal(failed.life.status, 'FAILED');
    assert.equal(failed.life.fault.code, 'E_NON_FINITE_ARITHMETIC');
    assert.equal(failed.life.fault.publicationEntered, true);
    assert.equal(failed.life.revision, 0);
    assert.deepEqual(failed.boundaries, []);
    assert.equal(failed.state.visible, true);
    assert.deepEqual(failed.components, ['Card']);
    assert.equal(failed.dom, 'true', 'Earlier text publication preceded the component getter fault');
    assert.deepEqual(failed.csp, []);
    assert.equal(errors.length, 1);
    assert.deepEqual(network, []);
    // Deliberately INCOMPLETE negative control: imitate root-map restoration
    // only. No renderer call or recovery is performed or described as P2.
    const rootOnlyRestored = await page.evaluate(snapshot => {
      for (const key of Object.keys(jtml.state)) delete jtml.state[key];
      Object.assign(jtml.state, snapshot);
      return {state: structuredClone(jtml.state), dom: document.querySelector('.before').textContent.trim(),
        components: jtml.getComponentInstances().map(instance => instance.component),
        life: __jtml_test_failure(), dispatch: jtml.runAction('reveal')};
    }, before.state);
    assert.deepEqual(rootOnlyRestored.state, before.state);
    assert.notEqual(rootOnlyRestored.dom, before.dom);
    assert.equal(rootOnlyRestored.life.status, 'FAILED');
    assert.equal(rootOnlyRestored.dispatch, false);
    assert.deepEqual(rootOnlyRestored.components, ['Card']);
    report.observations = {before, failed, rootOnlyRestored};
    report.conclusion = 'Root-state-only restoration leaves changed DOM and revoked authority; not P2';
    console.log('PASS P2 feasibility negative control:', JSON.stringify(report.size), report.conclusion);
  } finally {await browser.close();}
})().catch(error => {report.infrastructureError = String(error); console.error(error); process.exitCode = 1;})
.finally(async () => {
  if (server.listening) await new Promise(resolve => server.close(resolve));
  fs.rmSync(work, {recursive: true, force: true});
  const output = path.join(root, 'dist/core-reference/p2-feasibility.json');
  fs.mkdirSync(path.dirname(output), {recursive: true});
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
});
