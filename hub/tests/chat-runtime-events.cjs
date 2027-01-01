'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=(quick,test)=>require('./terminal-phase-fixture.cjs')('codex',
  async({open,show,write,overview,until,term,cli,server})=>{
    const append=text=>fs.appendFileSync(cli,JSON.stringify({type:'response_item',timestamp:new Date().toISOString(),
      payload:{type:'message',role:'assistant',content:[{type:'output_text',text}]}})+'\n');
    write('\x1b[2J\x1b[H› 작업 요청\r\n◦ Working (1s • esc to interrupt)\r\n');
    await until(async()=>(await overview()).status==='busy');
    const pages=[];
    for(const width of [390,1280]){
      const calls=[];
      const page=await open(width,async p=>{
        p.on('request',r=>{
          const path=new URL(r.url()).pathname;
          if(['/api/events','/api/transcript','/api/term/read','/api/chat-progress'].includes(path))calls.push(path);
        });
        if(quick)await require('./chat-runtime-quick.cjs')(p,server);
        await p.addInitScript(()=>{
          // Rust samples files at 550ms. Repeat the first real change at the browser boundary.
          let start;
          Object.defineProperty(window,'startHubEvents',{get:()=>start,set:fn=>{
            start=handlers=>{
              window.notify=handlers.transcript;
              handlers.transcript=event=>{
                window.change=event;
                for(let i=0;i<20;i++)notify(event);
              };
              return fn(handlers);
            };
          }});
        });
      });
      await show(page,'chat');
      await page.waitForFunction(()=>state.chatEventsOnline?.());
      await page.locator('.chat-live-pre').first().waitFor();
      a.equal(await page.evaluate(async()=>{
        await document.querySelector('.chat-scroll')._triggerPoll();
        return currentSessionId();
      }),term.meta.sessionId);
      a.equal(calls.includes('/api/events'),!quick);
      pages.push({page,calls,width});
    }
    for(const {page,calls} of pages){
      calls.length=0;
      await page.evaluate(()=>notify({sessionId:'other'}));
    }
    await test({pages,append});
  });
