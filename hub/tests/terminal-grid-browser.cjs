'use strict';
const a=require('node:assert/strict'),wait=require('node:timers/promises').setTimeout;
require('./terminal-phase-fixture.cjs')('codex',async({open,show,write,until,output,read})=>{
  let size;
  const p=await open(1280,page=>page.on('websocket',ws=>{
    const url=new URL(ws.url());
    if(url.pathname!=='/ws/term'||url.searchParams.has('preview'))return;
    ws.on('framereceived',m=>{
      const f=JSON.parse(m.payload);
      if(f.type==='resize')size=[f.cols,f.rows];
    });
  }));
  const visible=hidden=>p.evaluate(hidden=>{
    if(hidden)Object.defineProperty(document,'hidden',{configurable:true,value:true});
    else delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  },hidden);
  const rows=p.locator('#termwrap .xterm-rows');
  const sizes=[[1280,850],[860,630],[390,844],[390,530],[1280,760]];
  await show(p,'split');
  let i=0;
  for(const [width,height] of sizes){
    await p.setViewportSize({width,height});
    await wait(350);
    if(!await rows.isVisible())await p.click('#bar [data-dock-toggle=term]');
    await rows.waitFor();
    await wait(250);
    await visible(true);
    const tag='INPUT-'+(++i);
    write(('x'.repeat(18)+'\r\n').repeat(2500)+tag);
    await until(async()=>(await output()).includes(tag));
    await visible(false);
    await rows.filter({hasText:tag}).waitFor();
    const grid=await rows.evaluate(el=>{
      const screen=[...themedTerminals].find(t=>t.element.contains(el));
      const row=el.lastElementChild.getBoundingClientRect(),wrap=el.closest('#termwrap').getBoundingClientRect();
      return {last:el.lastElementChild.textContent.trim(),bottom:row.bottom,bound:Math.min(wrap.bottom,innerHeight),
        grid:[screen.cols,screen.rows],overflow:document.documentElement.scrollWidth-innerWidth};
    });
    console.log(width,height,grid,size);
    a.equal(grid.last,tag);
    a.deepEqual(grid.grid,size);
    a.equal(grid.overflow,0);
    a.ok(grid.bottom<=grid.bound+1);
  }
  a.equal(read('keys'),'');
  console.log('PASS split resize, visibility recovery, 12500 lines, bottom row');
}).catch(e=>{console.error(e);process.exitCode=1});
