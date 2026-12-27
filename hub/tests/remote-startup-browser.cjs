'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const open of ['t:2&tab=chat','session:aaaaaaaa-bbbb-cccc-dddd-000000000002&tab=chat','projects','usage']){
      const p=await browser.newPage({viewport:{width:390,height:800}});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(7000);
      await p.addInitScript(()=>{
        window.HUB_RELAY=true;
        window.log=[];
        const original=window.fetch,queue=[];
        let slots=0;
        window.fetch=async function(path,opts){
          if(!String(path).startsWith('/api/')||path.includes('/events'))return original(path,opts);
          const entry={name:path.split('?')[0].slice(5),start:performance.now()};
          log.push(entry);
          if(slots>=5)await new Promise(resolve=>queue.push(resolve));
          slots++;
          try{
            await new Promise(resolve=>setTimeout(resolve,165));
            if(entry.name==='recent')return Response.json({sessions:[{
              sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',agent:'codex',mtime:window.changed?1235:1234
            }]});
            return await original(path,opts);
          }finally{
            entry.end=performance.now();
            slots--;
            queue.shift()?.();
          }
        };
      });
      await p.goto(app.url+'/?open='+open);
      await p.waitForFunction(()=>booted);
      const chat=open.includes('chat');
      if(chat)await p.waitForSelector('[data-gi]',{state:'attached'});
      else await p.waitForFunction(name=>log.some(x=>x.name===name&&x.end),open);
      const {kind,reads,ms}=await p.evaluate(()=>({kind:state.sel.kind,reads:log,ms:Math.round(performance.now())}));
      const names=reads.map(x=>x.name);
      if(chat){
        assert.ok(names.includes('transcript'));
        assert.ok(names.indexOf('transcript')<names.indexOf('ui-prefs'));
        if(open.startsWith('session:'))assert.ok(reads.find(x=>x.name==='recent').start<reads.find(x=>x.name==='overview').end);
        assert.ok(!names.includes('research'));
        if(kind==='term'){
          await p.waitForFunction(()=>log.some(x=>x.name==='recent'&&x.end));
          await p.waitForTimeout(300);
          assert.equal(await p.evaluate(()=>log.filter(x=>x.name==='transcript').length),1);
          await p.evaluate(async()=>{
            state.chatEventsOnline=()=>false;
            window.changed=true;
            await refreshRecent();
          });
          await p.waitForFunction(()=>log.filter(x=>x.name==='transcript'&&x.end).length===2);
        }
      }else{
        assert.equal(kind,open);
        assert.equal(names.filter(x=>x===open).length,1);
      }
      assert.deepEqual(errors,[]);
      console.log(kind,ms,names.slice(0,8).join(' '));
      await p.close();
    }
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
