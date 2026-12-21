/*
 * @mchiver/basic-script-access, under Node:
 *
 *   const BasicScript = require('@mchiver/basic-script');
 *   const access = require('@mchiver/basic-script-access')(BasicScript);
 *
 * What lets BasicScript scripts reach outside themselves: files, programs and the internet.
 * The language ships none of it. A host that wants it takes this package, hands it the engine
 * it uses, and offers its scripts what it chooses:
 *
 *   access.install(runtime, { files: { folder: '...' }, programs: { folder: '...' }, web: true });
 *
 * gives the scripts of that Runtime the objects Files, Programs and Web: each one that is named,
 * with its options or with true. One that is not named is not there. Or a host makes the
 * objects itself and hands them over under names of its choosing:
 *
 *   access.files(runtime, options)       Read, Write                  (node.js)
 *   access.programs(runtime, options)    Run                          (node.js)
 *   access.web(runtime, options)         Get, Post                    (web.js)
 *
 * None of them does anything before the gate of the engine has allowed it: the host is asked
 * through host.allow of the Runtime, before each act, every time. A Runtime without host.allow
 * has no gate, and is refused here: making an object for it throws.
 *
 * The package is handed the engine and never requires it. Its package.json names the engine
 * as a peer, so that npm says which versions of it these objects were built against.
 */
'use strict';

const makeNode = require('./node');
const makeWeb = require('./web');

function optionsOf(value) {
  return value === true ? {} : value;
}

module.exports = function (BasicScript) {
  if (!BasicScript || typeof BasicScript.err !== 'function' || typeof BasicScript.Runtime !== 'function') {
    throw new TypeError("@mchiver/basic-script-access is handed the engine: require('@mchiver/basic-script-access')(require('@mchiver/basic-script'))");
  }
  const node = makeNode(BasicScript);
  const web = makeWeb(BasicScript);

  /** Gives a Runtime the objects that are named in what: files, programs, web, each true or its options. */
  function install(runtime, what) {
    const chosen = what || {};
    /* All are made before any is handed over, so that a Runtime without a gate gets none. */
    const made = {};
    if (chosen.files) made.Files = node.files(runtime, optionsOf(chosen.files));
    if (chosen.programs) made.Programs = node.programs(runtime, optionsOf(chosen.programs));
    if (chosen.web) made.Web = web(runtime, optionsOf(chosen.web));
    Object.keys(made).forEach(function (name) { runtime.setGlobal(name, made[name]); });
    return runtime;
  }

  return { files: node.files, programs: node.programs, web: web, install: install };
};
