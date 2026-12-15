'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');
const {createHubEvents} = require('../hub-events');
const {createChatProgress} = require('../chat-progress');
const {progressTranscript} = require('../chat-progress-transcript');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

(async()=>{
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(),'hub-agy-progress-'));
  const term = {id:'1',meta:{sessionId:'agy-test'}};
  const events = createHubEvents();
  const p = createChatProgress({baseDir,agentOf:()=>'agy',terms:new Map([['1',term]]),publishEvent:events.publish});
  const handle = require('../chat-progress-routes')(p);
  const body = async req=>{let s='';for await (const chunk of req) s+=chunk;return JSON.parse(s);};
  const send = (res,status,data)=>res.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(data));
  const app = await fixture({list:()=>[],hidden:()=>new Set()},(u,req,res)=>{
    if (u.pathname==='/api/events') {events.connect(req,res);return true;}
    return handle(u.pathname,u,req,res,body,send);
  });
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    const page = await browser.newPage({viewport:{width:390,height:740}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>localStorage.setItem('ach-session-filter','live'));
    page.setDefaultTimeout(6000);
    await page.goto(app.url);
    await page.evaluate(()=>select({kind:'term',id:'1'},'chat'));
    await page.locator('.smart-switch:visible').press('Space');
    await page.locator('.smart-switch:enabled[aria-checked=true]').waitFor();
    const s=progressTranscript({id:term.meta.sessionId,agent:'agy'},p.change);
    for(let i=0;i<2;i++){
      const req=p.prepare(term,'검증','agy');
      s.user(req.text);
      for(const n of [30,75,100]){
        s.agy({status:'DONE',tool_calls:n<100?[{name:'read_file'}]:[]},
          '[[HUB_PROGRESS|'+req.id+'|'+n+'|검증]]'+(n===100?'\n완료':''));
        await page.locator('.smart-meter[aria-valuenow="'+n+'"]').waitFor();
      }
      await page.locator('.chat-progress-host[data-status=done]').waitFor();
    }
    assert.deepEqual(errors,[]);
    console.log('PASS AGY terminal SMART · 30 → 75 → 100 twice');
  } finally {
    await browser.close();
    await app.close();
    fs.rmSync(baseDir,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
