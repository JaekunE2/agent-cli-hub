'use strict';
const a=require('node:assert/strict');
require('./terminal-phase-fixture.cjs')('codex',async({open,show,write,read,output,until})=>{
  const polls=[];
  const p=await open(1280,async page=>{
    page.on('response',r=>{
      const u=new URL(r.url());
      if(u.pathname==='/api/term/stream'&&r.request().method()==='GET')polls.push(u.searchParams.get('cursor'));
    });
    await page.addInitScript(()=>{
      window.deltas=[];
      window.WebSocket=class extends WebSocket{
        constructor(url,...args){
          const u=new URL(url);
          const viewer=u.pathname==='/ws/term'&&!u.searchParams.has('preview');
          if(viewer&&window.noWS)throw Error('test fallback');
          super(url,...args);
          if(!viewer)return;
          window.viewer=this;
          this.addEventListener('message',e=>{
            const m=JSON.parse(e.data);
            if(m.type==='data'&&'resumed' in m)window.deltas.push(m);
          });
        }
      };
    });
  });
  const rows=p.locator('#termwrap .xterm-rows');
  write('\x1b[2J\x1b[H'+'history\r\n'.repeat(95)+'START\r\n');
  await show(p,'screen');
  await rows.filter({hasText:'START'}).waitFor();
  await p.locator('#termwrap .xterm-helper-textarea').press('ArrowUp');
  await until(()=>read('keys')==='\x1b[A');
  await p.evaluate(()=>viewer.close());
  write('RECONNECT\r\n');
  await rows.filter({hasText:'RECONNECT'}).waitFor();
  await p.evaluate(()=>{window.noWS=true;viewer.close()});
  write('HTTP-GAP\r\n');
  await rows.filter({hasText:'HTTP-GAP'}).waitFor();
  a.ok(polls[0]);
  await p.evaluate(()=>window.noWS=false);
  await p.waitForFunction(()=>deltas.length===3,null,{timeout:16000});
  write('WS-GAP\r\n');
  await rows.filter({hasText:'WS-GAP'}).waitFor();
  const frames=await p.evaluate(()=>deltas);
  a.deepEqual(frames.map(f=>f.resumed),[false,true,true]);
  a.ok(!frames[1].data.includes('START')&&!frames[2].data.includes('RECONNECT'));
  const lines=await rows.innerText();
  for(const tag of ['START','RECONNECT','HTTP-GAP','WS-GAP'])a.equal(lines.split(tag).length,2);
  a.equal(read('keys'),'\x1b[A');
  a.ok((await output()).includes('WS-GAP'));
  console.log('PASS WS reconnect, HTTP recovery, WS upgrade, no missing or replayed input/output');
}).catch(e=>{console.error(e);process.exitCode=1});
