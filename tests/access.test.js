'use strict';

/*
 * Files, Programs and Web: each does what it says, and does nothing before the gate of the
 * engine (host.allow of the Runtime) has allowed it.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const BasicScript = require('@mchiver/basic-script');
const access = require('..')(BasicScript);

/** A Runtime with the access objects, whose host answers the gate with answer(act) and notes what it was asked. */
function make(source, answer, what, options) {
  const asked = [];
  const host = {
    allow: function (act) {
      asked.push(act.kind + ' ' + act.target);
      return typeof answer === 'function' ? answer(act) : answer;
    }
  };
  const runtime = new BasicScript.Runtime(Object.assign({ maxSteps: 200000, host: host }, options || {}));
  access.install(runtime, what);
  runtime.load(BasicScript.compile(source, { name: 'Act.bas' }));
  return { runtime: runtime, asked: asked };
}

async function fails(promise, number, pattern) {
  await assert.rejects(promise, function (error) {
    assert.ok(error instanceof BasicScript.RuntimeError, String(error));
    assert.equal(error.number, number, error.message);
    if (pattern) assert.match(error.message, pattern);
    return true;
  });
}

function folder(t) {
  const made = fs.mkdtempSync(path.join(os.tmpdir(), 'basic-script-'));
  t.after(function () { fs.rmSync(made, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  return made;
}

/** A server on this machine: /text answers, /echo gives back what was sent, /moved points to /text, /away to another server, /missing is 404. */
async function server(t) {
  const seen = [];
  const made = http.createServer(function (request, response) {
    let body = '';
    request.on('data', function (chunk) { body += chunk; });
    request.on('end', function () {
      seen.push(request.method + ' ' + request.url);
      if (request.url === '/text') {
        response.end('the text');
      } else if (request.url === '/echo') {
        response.end(request.method + ' ' + request.headers['content-type'] + ' ' + body);
      } else if (request.url === '/moved') {
        response.writeHead(302, { Location: '/text' });
        response.end();
      } else if (request.url === '/away') {
        response.writeHead(302, { Location: 'http://elsewhere.invalid/secret' });
        response.end();
      } else if (request.url === '/round') {
        response.writeHead(302, { Location: '/round' });
        response.end();
      } else {
        response.writeHead(404);
        response.end('nothing here');
      }
    });
  });
  await new Promise(function (resolve) { made.listen(0, '127.0.0.1', resolve); });
  t.after(function () { made.close(); });
  return { base: 'http://127.0.0.1:' + made.address().port, seen: seen };
}

/* ---- Files ------------------------------------------------------------------------------- */

const FILES = [
  'Function ReadIt(name)',
  '  ReadIt = Files.Read(name)',
  'End Function',
  'Sub WriteIt(name, text)',
  '  Files.Write name, text',
  'End Sub',
  'Function Copy(from, into)',
  '  Files.Write into, UCase(Files.Read(from))',
  '  Copy = Len(Files.Read(into))',
  'End Function'
].join('\n');

test('files: reads and writes text in the host\'s folder, after the gate allowed each', async function (t) {
  const home = folder(t);
  fs.writeFileSync(path.join(home, 'notes.txt'), 'héllo\nworld');
  const made = make(FILES, true, { files: { folder: home } });
  assert.equal(await made.runtime.call('ReadIt', ['notes.txt']), 'héllo\nworld');
  await made.runtime.call('WriteIt', ['out.txt', 'written']);
  assert.equal(fs.readFileSync(path.join(home, 'out.txt'), 'utf8'), 'written');
  assert.equal(await made.runtime.call('Copy', ['notes.txt', 'copy.txt']), 11);
  assert.equal(fs.readFileSync(path.join(home, 'copy.txt'), 'utf8'), 'HÉLLO\nWORLD');
  assert.deepEqual(made.asked, [
    'file.read ' + path.join(home, 'notes.txt'),
    'file.write ' + path.join(home, 'out.txt'),
    'file.read ' + path.join(home, 'notes.txt'),
    'file.write ' + path.join(home, 'copy.txt'),
    'file.read ' + path.join(home, 'copy.txt')
  ]);
});

test('files: refused, nothing is read and nothing is written', async function (t) {
  const home = folder(t);
  fs.writeFileSync(path.join(home, 'notes.txt'), 'kept');
  const made = make(FILES, function (act) { return act.kind === 'file.read'; }, { files: { folder: home } });
  await fails(made.runtime.call('WriteIt', ['notes.txt', 'spoilt']), 70, /file\.write /);
  await fails(made.runtime.call('WriteIt', ['new.txt', 'x']), 70);
  assert.equal(fs.readFileSync(path.join(home, 'notes.txt'), 'utf8'), 'kept');
  assert.equal(fs.existsSync(path.join(home, 'new.txt')), false);
  const closed = make(FILES, false, { files: { folder: home } });
  await fails(closed.runtime.call('ReadIt', ['notes.txt']), 70, /file\.read /);
});

test('files: the gate is told the whole path, also of a name that leaves the folder', async function (t) {
  const home = folder(t);
  const inner = path.join(home, 'inner');
  fs.mkdirSync(inner);
  fs.writeFileSync(path.join(home, 'above.txt'), 'above');
  const made = make(FILES, function (act) { return act.target.startsWith(inner + path.sep); }, { files: { folder: inner } });
  await fails(made.runtime.call('ReadIt', ['../above.txt']), 70);
  await fails(made.runtime.call('ReadIt', [path.join(home, 'above.txt')]), 70);
  assert.deepEqual(made.asked, ['file.read ' + path.join(home, 'above.txt'), 'file.read ' + path.join(home, 'above.txt')]);
});

test('files: what goes wrong is an error Visual Basic knows', async function (t) {
  const home = folder(t);
  const made = make(FILES, true, { files: { folder: home } });
  await fails(made.runtime.call('ReadIt', ['absent.txt']), 53, /absent\.txt/);
  await fails(made.runtime.call('WriteIt', ['no-folder/x.txt', 'x']), 76);
  await fails(made.runtime.call('ReadIt', ['.']), 75);
  await fails(made.runtime.call('ReadIt', ['']), 5);
  await fails(made.runtime.call('ReadIt', ['  ']), 5);
  assert.equal(made.asked.length, 3, 'a call without a name does not reach the gate');
});

/* ---- Programs ---------------------------------------------------------------------------- */

const PROGRAMS = 'Function Run(command)\n  Run = Programs.Run(command)\nEnd Function';
const NODE = '"' + process.execPath + '"';

test('programs: runs a command in the host\'s folder and gives what it printed', async function (t) {
  const home = folder(t);
  fs.writeFileSync(path.join(home, 'say.js'), 'process.stdout.write("said in " + require("path").basename(process.cwd()))');
  const made = make(PROGRAMS, true, { programs: { folder: home } });
  assert.equal(await made.runtime.call('Run', [NODE + ' say.js']), 'said in ' + path.basename(home));
  assert.deepEqual(made.asked, ['program.run ' + NODE + ' say.js']);
});

test('programs: refused, nothing runs', async function (t) {
  const home = folder(t);
  fs.writeFileSync(path.join(home, 'mark.js'), 'require("fs").writeFileSync("ran.txt", "ran")');
  const made = make(PROGRAMS, false, { programs: { folder: home } });
  await fails(made.runtime.call('Run', [NODE + ' mark.js']), 70, /program\.run /);
  assert.equal(fs.existsSync(path.join(home, 'ran.txt')), false);
  await fails(made.runtime.call('Run', ['']), 5);
  assert.equal(made.asked.length, 1);
});

test('programs: a command that fails, cannot be found or runs too long is error 440', async function (t) {
  const home = folder(t);
  fs.writeFileSync(path.join(home, 'fail.js'), 'console.error("it went wrong"); process.exit(3)');
  fs.writeFileSync(path.join(home, 'slow.js'), 'setTimeout(function () {}, 60000)');
  const made = make(PROGRAMS, true, { programs: { folder: home, timeout: 500 } });
  await fails(made.runtime.call('Run', [NODE + ' fail.js']), 440, /ended with code 3: it went wrong/);
  await fails(made.runtime.call('Run', ['no-such-program-anywhere-1234']), 440);
  await fails(made.runtime.call('Run', [NODE + ' slow.js']), 440, /stopped after 500 ms/);
});

/* ---- Web --------------------------------------------------------------------------------- */

const WEB = [
  'Function Fetch(address)',
  '  Fetch = Web.Get(address)',
  'End Function',
  'Function Send(address, text)',
  '  Send = Web.Post(address, text)',
  'End Function',
  'Function SendAs(address, text, kind)',
  '  SendAs = Web.Post(address, text, kind)',
  'End Function'
].join('\n');

test('web: gets and posts text, after the gate allowed the address', async function (t) {
  const there = await server(t);
  const made = make(WEB, true, { web: true });
  assert.equal(await made.runtime.call('Fetch', [there.base + '/text']), 'the text');
  assert.equal(await made.runtime.call('Send', [there.base + '/echo', 'héllo']), 'POST text/plain; charset=utf-8 héllo');
  assert.equal(await made.runtime.call('SendAs', [there.base + '/echo', '{"a":1}', 'application/json']), 'POST application/json {"a":1}');
  assert.deepEqual(made.asked, ['web.send ' + there.base + '/text', 'web.send ' + there.base + '/echo', 'web.send ' + there.base + '/echo']);
});

test('web: refused, nothing is sent', async function (t) {
  const there = await server(t);
  const made = make(WEB, false, { web: true });
  await fails(made.runtime.call('Fetch', [there.base + '/text']), 70, /web\.send /);
  await fails(made.runtime.call('Send', [there.base + '/echo', 'secret']), 70);
  assert.deepEqual(there.seen, []);
});

test('web: an address that points to another is followed only when the gate allows that one too', async function (t) {
  const there = await server(t);
  const open = make(WEB, true, { web: true });
  assert.equal(await open.runtime.call('Fetch', [there.base + '/moved']), 'the text');
  assert.deepEqual(open.asked, ['web.send ' + there.base + '/moved', 'web.send ' + there.base + '/text']);

  const narrow = make(WEB, function (act) { return act.target.startsWith(there.base + '/'); }, { web: true });
  await fails(narrow.runtime.call('Fetch', [there.base + '/away']), 70, /elsewhere\.invalid/);
  assert.deepEqual(narrow.asked, ['web.send ' + there.base + '/away', 'web.send http://elsewhere.invalid/secret']);

  await fails(open.runtime.call('Fetch', [there.base + '/round']), 440, /points on and on/);
});

test('web: an answer that is no success, an address nobody answers at, and what is no address', async function (t) {
  const there = await server(t);
  const made = make(WEB, true, { web: true });
  await fails(made.runtime.call('Fetch', [there.base + '/missing']), 440, /answered 404/);
  await fails(made.runtime.call('Fetch', ['http://127.0.0.1:1/']), 440);
  const before = made.asked.length;
  await fails(made.runtime.call('Fetch', ['file:///etc/passwd']), 5);
  await fails(made.runtime.call('Fetch', ['ftp://example.com/x']), 5);
  await fails(made.runtime.call('Fetch', ['example.com']), 5);
  await fails(made.runtime.call('Fetch', ['http://exa mple.com/']), 5);
  assert.equal(made.asked.length, before, 'what is no address does not reach the gate');
});

/* ---- What a host offers ------------------------------------------------------------------ */

test('a host offers what it chooses: an object that was not installed is not there', async function () {
  const source = 'Function Has()\n  On Error Resume Next\n  Dim x\n  x = Files.Read("a")\n  Has = Err.Number\nEnd Function\nFunction Net()\n  Net = Web.Get("http://127.0.0.1:1/")\nEnd Function';
  const none = make(source, true, {});
  assert.equal(await none.runtime.call('Has', []), 424);
  await fails(none.runtime.call('Net', []), 424);
  const bare = new BasicScript.Runtime({});
  bare.load(BasicScript.compile(source, { name: 'Bare.bas' }));
  assert.equal(await bare.call('Has', []), 424, 'the engine alone has no Files');
});

test('the access objects lead nowhere and cannot be changed by a script', async function (t) {
  const home = folder(t);
  const made = make([
    'Function Try(what)',
    '  Select Case what',
    '    Case 1: Set Try = Files.constructor',
    '    Case 2: Files.Read = 5',
    '    Case 3: Set Try = Programs.Run.constructor',
    '    Case 4: Set Try = Web.Get.call',
    '    Case 5: Files.Delete "x"',
    '  End Select',
    'End Function'
  ].join('\n'), true, { files: { folder: home }, programs: true, web: true });
  await fails(made.runtime.call('Try', [1]), 438);
  await fails(made.runtime.call('Try', [2]), 440);
  await fails(made.runtime.call('Try', [3]), 5);
  await fails(made.runtime.call('Try', [4]), 5);
  await fails(made.runtime.call('Try', [5]), 438);
});
