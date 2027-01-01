'use strict';
const a=require('node:assert/strict'),wait=require('node:timers/promises').setTimeout;
require('./terminal-phase-fixture.cjs')('agy',async({term,open,show,write,overview,until,read})=>{
  const display=msg=>write('\x1b[2J\x1b[H'+msg+'\r\n>');
  for(const width of [1280,390]){
    display('⠙ Running command… 10s');
    await until(async()=>(await overview()).status==='busy');
    const page=await open(width);
    await show(page,'screen');
    const rows=page.locator('#termwrap .xterm-rows');
    await rows.filter({hasText:'Running command'}).waitFor();
    const status=()=>page.evaluate(id=>termStatusMeta(state.terms.find(t=>t.id===id)),term.id);
    await until(async()=>(await status()).state==='busy');
    for(let i=0;i<16;i++){
      await wait(250);
      a.equal((await overview()).status,'busy');
      a.equal((await status()).label,'실행 중');
      if(i===10)display('⠋ thinking... (esc to cancel)');
    }
    display('완료');
    await rows.filter({hasText:'완료'}).waitFor();
    await until(async()=>(await overview()).status==='idle');
    await until(async()=>(await status()).state==='idle');
    await page.setViewportSize({width,height:590});
    await wait(1800);
    a.equal((await status()).state,'idle');
    a.equal((await overview()).status,'idle');
    a.equal(read('keys'),'');
    a.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await page.evaluate(()=>select({kind:'home'}));
    console.log('PASS AGY steady busy despite > prompt, quiet finish, resize',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
