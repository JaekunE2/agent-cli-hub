'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');

module.exports = function verify(base) {
  const cwd = path.join(base,'hub');
  const loader = fs.readFileSync(path.join(cwd,'hub-core.js'),'utf8');
  assert.ok(loader.length < 1500 && loader.includes('runBytecode'));
  assert.ok(!loader.includes('sourceMappingURL'));
  const files = fs.readdirSync(cwd).filter(f=>f.endsWith('.js'));
  const exceptions = ['i18n.js','hub-core.js'];
  for (const name of files.filter(n=>!exceptions.includes(n))) {
    const stub = fs.readFileSync(path.join(cwd,name),'utf8');
    assert.ok(stub.length < 250 && stub.includes('./hub-core.js'),name);
  }
  for (const lang of ['ko','en']) {
    execFileSync(path.join(base,'runtime/node.exe'),['--use-system-ca','-e',String.raw`
      const fs = require('node:fs');
      const assert = require('node:assert/strict');
      global.__achI18n = process.env.ACH_LANG === 'en';
      const read = fs.readFileSync;
      let damageNative = true;
      fs.readFileSync = function(file,...args) {
        const data = read(file,...args);
        if (damageNative && String(file).endsWith('hub-native.node')) data[0] ^= 1;
        if (!damageNative && String(file).endsWith('.jsc')) {
          assert.ok(file.endsWith(process.env.ACH_LANG+'.jsc'));
          data[0] ^= 1;
        }
        return data;
      };
      assert.throws(()=>require('./hub-core'),/Native module integrity check failed/);
      damageNative = false;
      assert.throws(()=>require('./hub-core'),/bytecode integrity check failed/);
      fs.readFileSync = read;
      const core = require('./hub-core');
      assert.ok(core.length > 500 && core.every(f=>typeof f === 'function'));
      assert.equal(typeof require('./hub-error-mail'),'function');
      assert.ok(require('./adapters'));
    `],{cwd,env:{...process.env,ACH_LANG:lang},stdio:'inherit',timeout:20000});
  }
  console.log('Verified bytecode loading and rejection of corrupted data in both languages.');
};
