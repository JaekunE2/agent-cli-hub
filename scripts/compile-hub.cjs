'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {translateJs} = require('../hub/i18n');

module.exports = function compile(out,source) {
  const compiler = require(path.join(out,'runtime/node_modules/bytenode'));
  const checks = {};
  for (const lang of ['ko','en']) {
    const code = lang === 'en' ? translateJs(source) : source;
    const bytes = compiler.compileCode(code,false,'hub-core');
    checks[lang] = createHash('sha256').update(bytes).digest('hex');
    fs.writeFileSync(path.join(out,'runtime',lang+'.jsc'),bytes);
  }
  // Keep the loader separate from the translated scripts and never emit a JS fallback.
  const nativeHash = createHash('sha256').update(fs.readFileSync(path.join(out,'runtime/hub-native.node'))).digest('hex');
  const loader = [
    "'use strict';",
    "if (process.version !== "+JSON.stringify(process.version)+" || process.arch !== "+JSON.stringify(process.arch)+")",
    "  throw new Error('Use the Node.js runtime bundled with Agent CLI Hub.');",
    "const lib = require('node:path').join(__dirname,'../runtime/hub-native.node');",
    "if (require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync(lib)).digest('hex') !== '"+nativeHash+"')",
    "  throw new Error('Native module integrity check failed. Repair the installation.');",
    "const lang = global.__achI18n ? 'en' : 'ko';",
    "const bytes = require('node:fs').readFileSync(require('node:path').join(__dirname,'../runtime',lang+'.jsc'));",
    "const expected = "+JSON.stringify(checks)+";",
    "if (require('node:crypto').createHash('sha256').update(bytes).digest('hex') !== expected[lang])",
    "  throw new Error('Hub bytecode integrity check failed. Repair the installation.');",
    "module.exports = require('../runtime/node_modules/bytenode').runBytecode(bytes);"
  ];
  fs.writeFileSync(path.join(out,'hub/hub-core.js'),loader.join('\n'));
};
