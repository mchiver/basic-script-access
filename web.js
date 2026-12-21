/*
 * @mchiver/basic-script-access: the internet, for scripts. For a browser and for Node; needs fetch.
 *
 *   page = Web.Get("https://example.com/")                    the text the address answers with
 *   answer = Web.Post("https://example.com/hook", text)       sends text, gives the text of the answer
 *   Web.Post "https://example.com/hook", text, "application/json"
 *
 * In a browser, load this file after the files of the engine; it adds BasicScript.access.web:
 *
 *   runtime.setGlobal('Web', BasicScript.access.web(runtime, { timeout: 30000 }));
 *
 * Under Node it is reached through index.js, which hands it the engine.
 *
 * Nothing is sent before the host has allowed it: each call asks the gate of the engine
 * (Runtime.ask) with the kind "web.send" and the address, and a refusal is error 70 in the
 * script. An address that answers by pointing to another is followed only after the gate has
 * allowed that one too (in a browser, which does not show where it points, such an answer is
 * an error). An answer that is not a success (404, 500) is error 440 with the number in its
 * description. A Runtime whose host has no gate (host.allow) is not given this object at all.
 */
(function (root) {
  'use strict';

  var KIND = 'web.send';
  var MOST_REDIRECTS = 5;

  /** The maker of Web, for the engine that is handed in. */
  function make(B) {
    var err = B.err;

    function address(value) {
      var text = value === undefined || value === null ? '' : String(value);
      if (!/^https?:\/\/[^\s]+$/i.test(text)) throw err(5, 'an address begins with http:// or https:// and has no spaces');
      return text;
    }

    /** One request; follows an answer that points elsewhere, asking the gate for each new address. */
    function request(runtime, target, options, timeout, hops) {
      var settings = { method: options.method, redirect: 'manual' };
      if (options.body !== undefined) {
        settings.body = options.body;
        settings.headers = { 'Content-Type': options.type };
      }
      if (timeout > 0 && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') settings.signal = AbortSignal.timeout(timeout);
      return fetch(target, settings).then(function (response) {
        if (response.type === 'opaqueredirect') throw new Error(target + ' points to another address, which a browser does not show; ask for that address itself');
        if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
          if (hops >= MOST_REDIRECTS) throw new Error(target + ' points on and on to other addresses');
          var next = new URL(response.headers.get('location'), target).href;
          if (!/^https?:/i.test(next)) throw new Error(target + ' points to ' + next + ', which is not an address of the web');
          /* 303, and 301 or 302 after a POST, are fetched with GET, as browsers do. */
          var again = response.status === 307 || response.status === 308 ? options : { method: 'GET' };
          return runtime.ask(KIND, next).then(function () { return request(runtime, next, again, timeout, hops + 1); });
        }
        if (!response.ok) throw new Error(target + ' answered ' + response.status + (response.statusText ? ' ' + response.statusText : ''));
        return response.text();
      });
    }

    function send(runtime, url, options, timeout) {
      var target = address(url);
      return runtime.ask(KIND, target).then(function () { return request(runtime, target, options, timeout, 0); });
    }

    /**
     * The Web object for the scripts of one Runtime.
     * options.timeout: the most milliseconds one request may take (30000 if not given; 0 for no limit).
     */
    return function web(runtime, options) {
      if (!runtime || typeof runtime.ask !== 'function') throw new TypeError('@mchiver/basic-script-access: Web needs a Runtime of @mchiver/basic-script');
      if (!runtime.host || typeof runtime.host.allow !== 'function') {
        throw new Error('@mchiver/basic-script-access: Web is not given to a Runtime without a gate. Give the Runtime host.allow(act), which is asked before each act.');
      }
      var timeout = options && options.timeout !== undefined ? options.timeout : 30000;
      return Object.freeze({
        Get: function (url) {
          return send(runtime, url, { method: 'GET' }, timeout);
        },
        Post: function (url, text, type) {
          return send(runtime, url, {
            method: 'POST',
            body: text === undefined || text === null ? '' : String(text),
            type: type === undefined || type === null ? 'text/plain; charset=utf-8' : String(type)
          }, timeout);
        }
      });
    };
  }

  if (typeof module === 'object' && module && module.exports) {
    module.exports = make;
  } else {
    root.BasicScript.access = root.BasicScript.access || {};
    root.BasicScript.access.web = make(root.BasicScript);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
