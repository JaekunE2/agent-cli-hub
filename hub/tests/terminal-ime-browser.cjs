'use strict';
const a=require('node:assert/strict'),wait=require('node:timers/promises').setTimeout;
require('./terminal-phase-fixture.cjs')('codex',async({open,show,write,read,until,overview})=>{
  for(const width of [1280,390]){
    const sent=[];
    write('\x1b[2J\x1b[H─ Worked for 10s ─\r\n• 완료\r\n› Ask anything\r\n? for shortcuts');
    await until(async()=>(await overview()).status==='idle');
    const page=await open(width,p=>p.on('request',r=>{
      if(new URL(r.url()).pathname==='/api/term/send')sent.push(r.postDataJSON().text);
    }));
    await show(page,'screen');
    const box=page.locator('#tin'),full='한글 입력 '+width;
    await page.locator('#termwrap .xterm-rows').filter({hasText:'완료'}).waitFor();
    if(!await box.isVisible())await page.click('#tDockToggle');
    await box.focus();
    await box.evaluate(el=>{
      el.value='취소';
      el.dispatchEvent(new CompositionEvent('compositionstart'));
      el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,cancelable:true}));
      el.dispatchEvent(new CompositionEvent('compositionend',{data:'취소'}));
      el.blur();
    });
    await wait(120);
    a.deepEqual(sent,[]);
    await box.focus();
    await box.evaluate(el=>{
      el.dispatchEvent(new CompositionEvent('compositionstart'));
      el.value='ㅎ';
      el.dispatchEvent(new InputEvent('input',{isComposing:true,bubbles:true}));
      el.dispatchEvent(new KeyboardEvent('keydown',{key:'Process',code:'Enter',keyCode:229,isComposing:true,cancelable:true}));
    });
    await wait(300);
    a.deepEqual(sent,[]);
    a.equal(await box.inputValue(),'ㅎ');
    await box.evaluate((el,text)=>{
      el.value=text;
      el.dispatchEvent(new CompositionEvent('compositionend',{data:text}));
      el.dispatchEvent(new InputEvent('input',{bubbles:true,data:text}));
      el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',cancelable:true}));
    },full);
    await until(()=>sent.length);
    await wait(350);
    a.deepEqual(sent,[full]);
    await until(()=>read('keys').includes(full));
    a.equal(read('keys').split(full).length,2);
    await page.evaluate(()=>select({kind:'home'}));
    console.log('PASS Korean IME, delayed commit, duplicate Enter, PTY once',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
