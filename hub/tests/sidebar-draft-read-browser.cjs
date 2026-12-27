'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const {app} = await require('./chat-session-fixture')();
  const b = await chromium.launch({args:['--disable-gpu']});
  try {
    const ctx = await b.newContext();
    const p = await ctx.newPage();
    p.setDefaultTimeout(6000);
    await p.goto(app.url + '/');
    await p.waitForFunction(()=>window.HUB_UX?.drafts);
    const counts = await p.evaluate(() => {
      const { drafts } = HUB_UX;
      const key = 'ach.chatDrafts.v1';
      for(let i=0;i<40;i++) drafts.set('sid'+i,'가'.repeat(8000));
      const get = Storage.prototype.getItem, parse = JSON.parse;
      let reads = 0, parses = 0, hits = 0;
      Storage.prototype.getItem = function(k) {
        if (k === key) reads++;
        return get.call(this,k);
      };
      JSON.parse = function(raw,...args) {
        if (raw.length > 300000) parses++;
        return parse(raw,...args);
      };
      try {
        const start = performance.now();
        for (let i=0;i<300;i++) if (drafts.has('sid'+i)) hits++;
        return {reads, parses, hits, ms:Math.round(performance.now()-start)};
      } finally { Storage.prototype.getItem = get; JSON.parse = parse; }
    });
    console.log(counts);
    assert.equal(counts.hits, 40);
    assert.ok(counts.reads <= 1 && counts.parses <= 1);
    assert.deepEqual(await p.evaluate(() => {
      const {drafts} = HUB_UX;
      const old = drafts.has('sid1');
      drafts.clear('sid1');
      const removed = drafts.has('sid1');
      drafts.set('sid1','updated');
      return [old,removed,drafts.get('sid1')];
    }),[true,false,'updated']);
    assert.deepEqual(await p.evaluate(() => {
      const {drafts} = HUB_UX;
      drafts.set('sid0','recent');
      drafts.set('new','new');
      return [drafts.get('sid0'),drafts.has('sid2')];
    }),['recent',false]);
    const second = await ctx.newPage();
    await second.goto(app.url + '/');
    await second.waitForFunction(()=>window.HUB_UX?.drafts);
    await second.evaluate(()=>HUB_UX.drafts.clear('sid1'));
    await p.waitForFunction(()=>!HUB_UX.drafts.has('sid1'));
    await second.evaluate(()=>HUB_UX.drafts.set('sid1','another tab'));
    await p.waitForFunction(()=>HUB_UX.drafts.get('sid1') === 'another tab');
    console.log('PASS bounded sidebar draft reads and cross-tab changes');
  } finally {await b.close(); await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
