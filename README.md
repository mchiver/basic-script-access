# @mchiver/basic-script-access

Files, programs and the internet for [BasicScript](https://github.com/mchiver/basic-script) scripts.

The language reaches nothing outside a script, and ships nothing that does. This package is what a host takes when it wants its scripts to: three objects, `Files`, `Programs` and `Web`. Each asks the host before every act.

```vb
text = Files.Read("notes.txt")
Files.Write "notes.txt", text
result = Programs.Run("git status")
page = Web.Get("https://example.com/")
Web.Post "https://example.com/hook", text
```

**These objects are a serious matter.** A script that may read files and send to the internet can send any file anywhere. Take this package only for scripts that need it, hand over only the objects they need, and answer the gate with care.

## Taking it

Next to the engine:

```
npm install @mchiver/basic-script @mchiver/basic-script-access
```

It is handed the engine and never requires it. It names the engine as a peer, `@mchiver/basic-script` 0.1.x: npm brings the engine when the program has none, and warns when the program has another version. Each version on npm is a tag in the repository, `v` and the number.

## Using it under Node

```js
const BasicScript = require('@mchiver/basic-script');
const access = require('@mchiver/basic-script-access')(BasicScript);

const runtime = new BasicScript.Runtime({
  maxSteps: 1000000,
  maxMs: 10000,
  host: {
    // The gate. Asked before every act. Only true, at once or as a promise, lets it go on.
    allow: async function (act) {
      // act = { kind: 'file.read', target: 'C:\\work\\notes.txt', script: 'Example.bas', line: 3 }
      return act.kind === 'file.read';
    }
  }
});
access.install(runtime, { files: { folder: 'C:/work' }, programs: { folder: 'C:/work' }, web: true });
```

`install` gives the scripts each object that is named, with its options or with `true`. One that is not named is not there. A host can also make the objects itself and hand them over under names of its own: `access.files(runtime, options)`, `access.programs(runtime, options)`, `access.web(runtime, options)`.

| Object | A script writes | The gate is asked | Options |
|---|---|---|---|
| `Files` | `Files.Read(name)`, `Files.Write name, text` | `file.read` or `file.write`, with the whole path | `folder`: where names that are not whole paths are taken from |
| `Programs` | `Programs.Run(command)` gives what the command printed | `program.run`, with the command | `folder`: where it runs. `timeout`: milliseconds before it is stopped, with everything it started (60000) |
| `Web` | `Web.Get(address)`, `Web.Post(address, text [, type])` give the text of the answer | `web.send`, with the address, and again for each address an answer points on to | `timeout`: milliseconds for one request (30000) |

## Using it in a browser

Only `Web` exists there. Load `web.js` after the engine's files; it adds `BasicScript.access.web`:

```js
runtime.setGlobal('Web', BasicScript.access.web(runtime));
```

The browser's own rules about other sites still apply.

## What a host must know

- **The gate is `host.allow(act)` of the Runtime.** It is asked before each act, every time. Only the answer `true` allows. A refusal is error 70, Permission denied, in the script, which it can handle with `On Error`.
- **A Runtime without a gate gets nothing.** The engine lets everything proceed when its host gives no `allow`, so this package refuses to make its objects for such a Runtime, with an error that says so.
- **Nothing is remembered.** What the person is shown, and how long an answer holds ("this time", "always", "for this task"), are the host's to build on the question.
- **`Files` does not confine a script to its folder.** A whole path and `..` are passed on, and the gate is told the path that results. Confining is the gate's answer.
- **`Programs.Run` hands the command to the shell of the machine.** Whoever allows a command allows all of it.
- While a script waits for the gate's answer, its limit of time does not run. The act itself counts.
- What scripts see is described in [docs/access.md](docs/access.md).

## Tests

```
npm install
npm test                 the three objects under Node, each behind the gate
npm run test:browser     Web in a browser
```

The browser test uses Playwright (`npx playwright install chromium`). To use a browser that is already installed, set `BROWSER_CHANNEL` to `chrome` or `msedge`.

## Files

| Path | Content |
|---|---|
| `index.js` | The way in under Node. |
| `node.js` | `Files` and `Programs`. |
| `web.js` | `Web`, for Node and for a browser. |
| `docs/access.md` | The three objects, for people writing scripts. |
| `tests/` | The tests. |

## Licence

MIT.
