'use strict';
const a=require('node:assert/strict');
const run=require('./terminal-phase-fixture.cjs');

run('codex',async({term,open,show,write,until,read,info,output})=>{
  for(const width of [1280,390]){
    const views=[];
    const p=await open(width,page=>page.on('websocket',ws=>{
      const url=new URL(ws.url());
      if(url.pathname!=='/ws/term'||url.searchParams.has('preview'))return;
      const frames=[];
      views.push({frames,ws,cursor:url.searchParams.get('cursor')});
      ws.on('framereceived',m=>{
        const f=JSON.parse(m.payload);
        if(f.type==='data')frames.push(f);
      });
    }));
    const marker='VIEW-'+width;
    write('\x1b[2J\x1b[H'+marker+'\r\n');
    const rows=p.locator('#termwrap .xterm-rows');
    await show(p,'screen');
    await rows.filter({hasText:marker}).waitFor();
    const draft=p.locator('#tin');
    if(!await draft.isVisible())await p.click('#tDockToggle');
    await draft.fill('작성 중 '+width);
    await p.locator('#termwrap .xterm-helper-textarea').press('x');
    const count=width===1280?1:2;
    await until(()=>read('keys').length>=count);
    for(let round=1;round<=2;round++){
      const old=views.at(-1);
      await p.evaluate(()=>select({kind:'home'}));
      await until(()=>old.ws.isClosed());
      const next='누락😀'+width+'-'+round;
      write(next+'\r\n');
      await until(async()=>(await output()).includes(next));
      await show(p,'screen');
      await rows.filter({hasText:next}).waitFor();
      const current=views.at(-1),first=current.frames[0];
      a.equal(current.cursor,old.frames.at(-1).cursor);
      a.equal(first.resumed,true);
      a.ok(first.data.includes(next)&&!first.data.includes(marker));
      const lines=await rows.innerText();
      for(const tag of [marker,next])a.equal(lines.split(tag).length,2);
      a.equal(await draft.inputValue(),'작성 중 '+width);
      a.equal(read('keys'),'x'.repeat(count));
      a.equal((await info()).pid,term.pid);
      a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    }
    a.equal(views.length,3);
    await p.evaluate(()=>select({kind:'home'}));
    console.log('PASS 2 viewer reopens, delta only, draft/PID retained, no input replay',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
