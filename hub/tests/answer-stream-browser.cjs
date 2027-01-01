'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
require('./terminal-phase-fixture.cjs')('codex',async({open,show,write,cli,overview,until,read})=>{
  const widths=[390,1200,1280],pages=[];
  let opens=0,closes=0;
  write('› 작업 요청\r\n◦ Working (1s • esc to interrupt)\r\n');
  await until(async()=>(await overview()).status==='busy');
  for(const width of widths){
    const p=await open(width,page=>page.on('websocket',ws=>{
      const url=new URL(ws.url());
      if(url.pathname!=='/ws/term'||!url.searchParams.has('answer'))return;
      opens++;
      ws.on('close',()=>closes++);
    }));
    await show(p,'chat');
    await p.locator('.chat-live-pre').waitFor();
    pages.push(p);
  }
  await until(()=>opens===widths.length);
  const answers=pages.map(p=>p.locator('[data-answer-stream]'));
  write('• 첫 문장');
  for(const answer of answers){
    await answer.waitFor();
    assert.equal(await answer.innerText(),'첫 문장');
    await answer.evaluate(e=>{e.dataset.check='stable';window.originalAnswer=e});
  }
  write(' 다음 문장');
  for(const answer of answers){
    await answer.filter({hasText:'다음 문장'}).waitFor();
    assert.equal(await answer.getAttribute('data-check'),'stable');
    assert.ok(await answer.evaluate(e=>e===window.originalAnswer));
  }
  const text='첫 문장 다음 문장';
  write('\x1b[2J\x1b[H─ Worked for 2s ─\r\n• '+text+'\r\n›\r\n? for shortcuts');
  fs.appendFileSync(cli,JSON.stringify({type:'response_item',timestamp:new Date().toISOString(),
    payload:{type:'message',role:'assistant',phase:'final_answer',content:[{type:'output_text',text}]}})+'\n');
  await until(async()=>(await overview()).status==='idle');
  for(const p of pages){
    await p.locator('.chat-scroll').evaluate(el=>el._triggerPoll());
    await p.locator('[data-answer-stream]').waitFor({state:'detached'});
    await p.getByText(text,{exact:true}).waitFor();
    assert.equal(await p.getByText(text,{exact:true}).count(),1);
    await p.close();
  }
  await until(()=>closes===opens);
  assert.equal(opens,widths.length);
  assert.equal(closes,opens);
  assert.equal(read('keys'),'');
  console.log('PASS Rust answer stream, stable node, one final answer, no open sockets',widths);
}).catch(e=>{console.error(e);process.exitCode=1});
