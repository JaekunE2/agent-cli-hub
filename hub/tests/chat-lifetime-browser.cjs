'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  let stream;
  const app = await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()}, (url,req,res) => {
    if (url.pathname !== '/api/transcript/sidechat') return false;
    stream = res;
    res.writeHead(200, {'Content-Type':'text/event-stream'});
    res.write('event: meta\ndata: {"jobId":"test"}\n\n');
    return true;
  });
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(app.url);
    await page.waitForFunction(() => state.chatEventsOnline);
    const client = await page.context().newCDPSession(page);
    async function count(expression,type) {
      const {result} = await client.send('Runtime.evaluate',{expression});
      const {listeners} = await client.send('DOMDebugger.getEventListeners',{objectId:result.objectId});
      return listeners.filter(l=>l.type===type).length;
    }
    const snapshot = () => Promise.all([count('document','keydown'),count('window','hub:pipeline-change')]);
    await page.evaluate(() => {
      select({kind:'term',id:'2'},'chat');
      window.reply = HUB_DIRECT_CLI.streamSidechat({question:'keep running'}, {
        onMeta:()=>{ window.started = true; }
      });
    });
    await page.waitForFunction(()=>window.started);
    await page.evaluate(()=>select({kind:'home'}));
    const before = await snapshot();
    await page.evaluate(async () => {
      for (let i=0;i<12;i++) {
        select({kind:'term',id:'2'},'chat');
        await new Promise(requestAnimationFrame);
        select({kind:'home'});
      }
    });
    assert.deepEqual(await snapshot(),before);
    stream.end('event: done\ndata: {"ok":true,"reply":"delivered"}\n\n');
    assert.equal(await page.evaluate(async ()=>(await window.reply).reply),'delivered');
    const stats = await page.evaluate(() => {
      const key = 'ach.directCalls.v1';
      const data = { s:[{id:'test',status:'running',jobId:'job'}] };
      const raw = JSON.stringify(data);
      localStorage.setItem(key, raw);
      const parse = JSON.parse;
      let parses = 0;
      JSON.parse = s => { if (s === raw) parses++; return parse(s); };
      try {
        const live = Array.from({length:100},()=>isDirectCallRunning('s','1'));
        localStorage.setItem(key,'{}');
        return [parses,live.every(Boolean),isDirectCallRunning('s','1')];
      } finally { JSON.parse = parse; }
    });
    assert.deepEqual(stats,[1,true,false]);
    console.log('PASS listener counts stable, in-flight reply delivered after navigation');
  } finally { await browser.close(); await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
