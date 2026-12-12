'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict'), vm = require('node:vm');
const read = name => require('node:fs').readFileSync(require('node:path').join(__dirname,'..','public',name+'.js'),'utf8');

test('inbox agrees with the usage page on quota, including secondary limits', () => {
  const inbox = read('hub-ops-ui'), usage = read('usage-ui');
  const script = new vm.Script(usage.slice(usage.indexOf('function usageWorstOf('),usage.indexOf('function viewUsage('))
    +inbox.slice(inbox.indexOf('function collectInboxEvents()'),inbox.indexOf('let previousInboxKeys'))
    +'collectInboxEvents().filter(e=>e.cat==="quota").length');
  for (const [ok,percent,expected] of [[true,95,1],[true,90,1],[true,89,0],[false,99,0],[true,null,0]]) {
    const accounts = [{ok,meters:[{usedPercent:15},{usedPercent:percent}]}];
    assert.equal(script.runInNewContext({state:{usage:{accounts}}}),expected);
  }
});
