#!/usr/bin/env node
/*
 * The browser test:  npm run test:browser
 *
 * Serves the files of the engine (from the @mchiver/basic-script package), web.js and the test page on
 * a free local port, and drives headless Chromium through Playwright: in a real browser a
 * script reaches an address only after the gate allowed it.
 *
 * Playwright's own Chromium is used (npx playwright install chromium). To use a browser
 * that is already installed instead, name it in BROWSER_CHANNEL: chrome or msedge.
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const BasicScript = require('@mchiver/basic-script');

const ROOT = path.resolve(__dirname, '..', '..');

/** The test page: the engine's files in their order, then web.js. */
function page() {
  const tags = BasicScript.FILES.map(function (file) { return '  <script src="/engine/' + file + '"></script>'; });
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <link rel="icon" href="data:,">',
    '  <title>BasicScript and the web in the browser</title>',
    '</head>',
    '<body>',
    tags.join('\n'),
    '  <script src="/web.js"></script>',
    '</body>',
    '</html>'
  ].join('\n');
}

/** Serves the engine's files, web.js and the page, and nothing else. */
function createServer() {
  return http.createServer(function (request, response) {
    const name = decodeURIComponent(request.url.split('?')[0]);
    const engine = /^\/engine\/([\w.-]+\.js)$/.exec(name);
    let body = null;
    let type = 'text/javascript; charset=utf-8';
    if (engine && BasicScript.FILES.indexOf(engine[1]) >= 0) {
      body = fs.readFileSync(path.join(BasicScript.FOLDER, engine[1]));
    } else if (name === '/web.js') {
      body = fs.readFileSync(path.join(ROOT, 'web.js'));
    } else if (name === '/page.html' || name === '/other.html') {
      body = page();
      type = 'text/html; charset=utf-8';
    }
    if (body === null) {
      response.writeHead(404, { 'Content-Type': 'text/plain' });
      response.end('Not found');
      return;
    }
    response.writeHead(200, { 'Content-Type': type });
    response.end(body);
  });
}

async function scenario(context, base) {
  const tab = await context.newPage();
  const problems = [];
  tab.on('pageerror', function (error) { problems.push('page error: ' + error.message); });
  await tab.goto(base + 'page.html');
  await tab.waitForFunction(function () { return window.BasicScript && BasicScript.access && BasicScript.access.web; });
  const result = await tab.evaluate(async function (base) {
    const asked = [];
    let withoutGate = '';
    try {
      BasicScript.access.web(new BasicScript.Runtime({}));
    } catch (error) {
      withoutGate = error.message;
    }
    const runtime = new BasicScript.Runtime({
      maxSteps: 100000,
      host: { allow: function (act) { asked.push(act.kind + ' ' + act.target + ' ' + act.script + ':' + act.line); return act.target.indexOf('/other') < 0; } }
    });
    runtime.setGlobal('Web', BasicScript.access.web(runtime));
    runtime.load(BasicScript.compile([
      'Function Fetch(address)',
      '  Fetch = Web.Get(address)',
      'End Function',
      'Function Careful(address)',
      '  On Error Resume Next',
      '  Web.Get address',
      '  Careful = Err.Number',
      'End Function'
    ].join('\n'), { name: 'Net.bas' }));
    await runtime.run();
    const text = await runtime.call('Fetch', [base + 'page.html']);
    const refused = await runtime.call('Careful', [base + 'other.html']);
    const missing = await runtime.call('Fetch', [base + 'absent.html']).then(function () { return 'answered'; }, function (error) { return error.number + ' ' + error.message; });
    return { found: text.indexOf('BasicScript and the web in the browser') >= 0, refused: refused, missing: missing, asked: asked, withoutGate: withoutGate };
  }, base);
  assert.equal(result.found, true);
  assert.equal(result.refused, 70);
  assert.match(result.missing, /^440 .*answered 404/);
  assert.match(result.withoutGate, /without a gate/);
  assert.deepEqual(result.asked, [
    'web.send ' + base + 'page.html Net.bas:2',
    'web.send ' + base + 'other.html Net.bas:6',
    'web.send ' + base + 'absent.html Net.bas:2'
  ]);
  assert.deepEqual(problems, []);
}

async function run() {
  const { chromium } = require('playwright');
  const server = createServer();
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch(process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {});
  try {
    const context = await browser.newContext();
    await scenario(context, base);
    console.log('ok      in the browser a script reaches an address only after the gate allowed it');
  } finally {
    await browser.close();
    await new Promise(function (resolve) { server.close(resolve); });
  }
}

run().catch(function (error) {
  console.log('FAILED  in the browser a script reaches an address only after the gate allowed it');
  console.error(error);
  process.exit(1);
});
