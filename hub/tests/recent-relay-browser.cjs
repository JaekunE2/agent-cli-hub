'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [390,1280]){
      const p=await browser.newPage({viewport:{width,height:820},isMobile:width<600,hasTouch:width<600});
      const errors=[];
      p.on('pageerror',err=>errors.push(err.message));
      await p.addInitScript(()=>window.HUB_RELAY=true);
      await p.goto(app.url+'/#home');
      await p.waitForFunction(()=>booted && state.recent.length && !hubReads.size);
      const result=await p.evaluate(async()=>{
        const original=requestHub;
        state.recentAgent='codex';
        let release,finish,filterCalls=0;
        const row=id=>({sessions:[{sessionId:id,title:id,agent:'codex'}]});
        try {
          requestHub=async(path,...rest)=>{
            if(!path.startsWith('/api/recent?'))return original(path,...rest);
            if(path.includes('fresh=1'))return row('new');
            if(!path.includes('agent='))return row('old');
            if(++filterCalls===1)return new Promise(done=>release=()=>done(row('old')));
            return row('new');
          };
          const old=refreshRecent();
          const manual=refreshRecent(true);
          await new Promise(done=>setTimeout(done,0));
          release();
          await Promise.all([manual,old]);
          const view=()=>[state.recent[0].sessionId,state.recentByAgent.codex[0].sessionId];
          const first=view();
          requestHub=async path=>path.includes('fresh=1')?new Promise(done=>finish=()=>done(row('latest'))):
            row(path.includes('agent=')?'latest':'stale');
          const scan=refreshRecent(true);
          const repeated=Array.from({length:20},()=>refreshRecent());
          finish();
          await Promise.all([scan,...repeated]);
          const last=view();
          let unblock;
          requestHub=async path=>path.includes('agent=codex')?
            new Promise(done=>unblock=()=>done(row('previous'))):row('switched');
          const stuck=refreshRecent(true);
          await new Promise(done=>setTimeout(done,0));
          state.recentAgent='claude';
          const latest=refreshRecent();
          await new Promise(done=>setTimeout(done,0));
          const early=state.recentByAgent.claude?.[0]?.sessionId;
          unblock();
          await Promise.all([latest,stuck]);
          return {first,last,filterCalls,early};
        } finally {requestHub=original}
      });
      assert.deepEqual(result,{first:['new','new'],last:['latest','latest'],filterCalls:2,early:'switched'});
      assert.deepEqual(errors,[]);
      console.log('PASS explicit refresh wins over pending relay reads',width);
      await p.close();
    }
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
