'use strict';
// Loads app modules outside Electron.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');

const root = path.join(__dirname, '..');

/** make require('electron') return the given object */
function stubElectron(stub) {
  const load = Module._load;
  Module._load = function (name, ...rest) { return name === 'electron' ? stub : load.call(this, name, ...rest); };
}

/** the renderer uses classic scripts: run one and hand back its top-level constants */
function loadSubs(settings = {}) {
  const code = fs.readFileSync(path.join(root, 'src/renderer/js/subs.js'), 'utf8');
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  return vm.runInNewContext(`${code}\n;({ SubParse, SubText })`, { App: { settings }, esc, console, window: {} });
}

module.exports = { stubElectron, loadSubs };
