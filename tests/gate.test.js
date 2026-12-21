'use strict';

/*
 * A Runtime without a gate gets nothing: the engine lets every act proceed when its host gives
 * no host.allow, so this package refuses to make its objects for such a Runtime.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const BasicScript = require('@mchiver/basic-script');
const makeAccess = require('..');

const access = makeAccess(BasicScript);

test('the package is handed the engine, and says so when it is not', function () {
  assert.throws(function () { makeAccess(); }, /is handed the engine/);
  assert.throws(function () { makeAccess({}); }, /is handed the engine/);
  assert.deepEqual(Object.keys(access).sort(), ['files', 'install', 'programs', 'web']);
});

test('a Runtime without a gate is given no object', function () {
  const runtime = new BasicScript.Runtime({});
  assert.throws(function () { access.files(runtime); }, /Files is not given to a Runtime without a gate/);
  assert.throws(function () { access.programs(runtime); }, /Programs is not given to a Runtime without a gate/);
  assert.throws(function () { access.web(runtime); }, /Web is not given to a Runtime without a gate/);
  assert.throws(function () { access.files({}); }, /needs a Runtime/);
  assert.throws(function () { access.web(null); }, /needs a Runtime/);
});

test('install hands over nothing when the Runtime has no gate', async function () {
  const runtime = new BasicScript.Runtime({});
  assert.throws(function () { access.install(runtime, { web: true, files: true }); }, /without a gate/);
  runtime.load(BasicScript.compile('Function Has()\n  On Error Resume Next\n  Dim x\n  x = Web.Get("http://127.0.0.1:1/")\n  Has = Err.Number\nEnd Function', { name: 'Bare.bas' }));
  assert.equal(await runtime.call('Has', []), 424, 'Web is not there');
});

test('install hands over the ones that are named, and no others', async function () {
  const runtime = new BasicScript.Runtime({ host: { allow: function () { return false; } } });
  access.install(runtime, { files: true });
  runtime.load(BasicScript.compile([
    'Function Try(what)',
    '  On Error Resume Next',
    '  Dim x',
    '  If what = 1 Then x = Files.Read("a.txt")',
    '  If what = 2 Then x = Programs.Run("echo")',
    '  If what = 3 Then x = Web.Get("http://127.0.0.1:1/")',
    '  Try = Err.Number',
    'End Function'
  ].join('\n'), { name: 'Named.bas' }));
  assert.equal(await runtime.call('Try', [1]), 70, 'Files is there, and the gate refuses');
  assert.equal(await runtime.call('Try', [2]), 424);
  assert.equal(await runtime.call('Try', [3]), 424);
});
